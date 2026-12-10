package com.slipsaathi.service;

import com.slipsaathi.config.AppProperties;
import com.slipsaathi.domain.*;
import com.slipsaathi.dto.KioskDtos.CreateTicketRequest;
import com.slipsaathi.dto.KioskDtos.CreateTicketResponse;
import com.slipsaathi.dto.StaffDtos.LedgerEntryDto;
import com.slipsaathi.dto.StaffDtos.TicketViewDto;
import com.slipsaathi.exception.ApiException;
import com.slipsaathi.repository.*;
import com.slipsaathi.security.BankSecurityUtils;
import com.slipsaathi.security.StaffPrincipal;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class TransactionService {
  private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
  private static final DateTimeFormatter TIME_FMT = DateTimeFormatter.ofPattern("hh:mm a").withZone(IST);
  private static final int MAX_TOKEN_RETRIES = 8;

  private final TransactionTicketRepository ticketRepo;
  private final BankAccountRepository accountRepo;
  private final BankBranchRepository bankRepo;
  private final LedgerEntryRepository ledgerRepo;
  private final OtpService otpService;
  private final SmsService smsService;
  private final OnboardingService onboardingService;
  private final AuditService auditService;
  private final AppProperties properties;
  private final TransactionTemplate requiresNewTx;

  public TransactionService(
      TransactionTicketRepository ticketRepo,
      BankAccountRepository accountRepo,
      BankBranchRepository bankRepo,
      LedgerEntryRepository ledgerRepo,
      OtpService otpService,
      SmsService smsService,
      OnboardingService onboardingService,
      AuditService auditService,
      AppProperties properties,
      PlatformTransactionManager transactionManager) {
    this.ticketRepo = ticketRepo;
    this.accountRepo = accountRepo;
    this.bankRepo = bankRepo;
    this.ledgerRepo = ledgerRepo;
    this.otpService = otpService;
    this.smsService = smsService;
    this.onboardingService = onboardingService;
    this.auditService = auditService;
    this.properties = properties;
    this.requiresNewTx = new TransactionTemplate(transactionManager);
    this.requiresNewTx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
  }

  public CreateTicketResponse createTicket(CreateTicketRequest req, String idempotencyKey) {
    if (req.maskedAccount() != null && BankSecurityUtils.normalizeDigits(req.maskedAccount()).length() > 4) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "BAD_REQUEST", "maskedAccount cannot contain more than 4 digits.");
    }

    long[] nextMinSeq = {1L};
    for (int attempt = 0; attempt < MAX_TOKEN_RETRIES; attempt++) {
      try {
        return requiresNewTx.execute(_status -> createTicketAttempt(req, idempotencyKey, nextMinSeq));
      } catch (DataIntegrityViolationException ex) {
        if (attempt == MAX_TOKEN_RETRIES - 1) {
          throw new ApiException(HttpStatus.CONFLICT, "TOKEN_CONFLICT",
              "Unable to assign a unique queue token. Please try again.");
        }
      }
    }
    throw new ApiException(HttpStatus.CONFLICT, "TOKEN_CONFLICT", "Unable to assign a unique queue token.");
  }

  private CreateTicketResponse createTicketAttempt(
      CreateTicketRequest req,
      String idempotencyKey,
      long[] nextMinSeq) {

    if (idempotencyKey != null && !idempotencyKey.isBlank()) {
      Optional<TransactionTicket> existing = ticketRepo.findByIdempotencyKey(idempotencyKey.trim());
      if (existing.isPresent()) {
        TransactionTicket t = existing.get();
        return new CreateTicketResponse(t.getId(), t.getToken(), t.getStatus(), t.getPriority());
      }
    }

    BankBranch branch = bankRepo.findByCode(req.branchCode().trim())
        .filter(BankBranch::isActive)
        .orElseThrow(() -> new ApiException(HttpStatus.BAD_REQUEST, "BAD_REQUEST", "Selected branch does not exist."));
    String zoneCode = branch.getZoneCode();
    String txType = req.type();

    BankAccount linkedAccount = null;
    if (req.accountId() != null) {
      linkedAccount = accountRepo.findByIdForUpdate(req.accountId())
          .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Linked bank account not found."));
      if (!"ACTIVE".equals(linkedAccount.getStatus())) {
        throw new ApiException(HttpStatus.FORBIDDEN, "ACCOUNT_NOT_ACTIVE", "Account must be verified by Manager/Sub-Manager first.");
      }
    }

    boolean otpVerified = false;
    if ("withdraw".equals(txType)) {
      if (linkedAccount == null) {
        throw new ApiException(HttpStatus.FORBIDDEN, "OTP_REQUIRED",
            "Cash withdrawal requires verified customer account lookup and Mobile OTP.");
      }
      otpService.consumeVerificationToken(req.otpVerificationToken(), linkedAccount.getId());
      otpVerified = true;
    } else if (("fd".equals(txType) || "address".equals(txType)) && linkedAccount != null) {
      otpService.consumeVerificationToken(req.otpVerificationToken(), linkedAccount.getId());
      otpVerified = true;
    }

    BigDecimal amount = req.amount() != null ? req.amount() : BigDecimal.ZERO;
    String today = LocalDate.now(IST).toString();

    if (linkedAccount != null && ("withdraw".equals(txType) || "fd".equals(txType))) {
      if (amount.compareTo(BigDecimal.ZERO) <= 0) {
        throw new ApiException(HttpStatus.BAD_REQUEST, "BAD_REQUEST", "Amount must be greater than zero.");
      }
      if (linkedAccount.getBalance().compareTo(amount) < 0) {
        throw new ApiException(HttpStatus.BAD_REQUEST, "INSUFFICIENT_FUNDS",
            "Insufficient account balance for this transaction.");
      }
      if ("withdraw".equals(txType)) {
        validateAndNextDailyWithdrawn(linkedAccount, today, amount);
      }
    }

    String pendingNewAddress = ("address".equals(txType) && req.newAddress() != null && !req.newAddress().isBlank())
        ? req.newAddress().trim().toUpperCase()
        : null;

    boolean highValue = "withdraw".equals(txType)
        && amount.compareTo(properties.banking().highValueApprovalThreshold()) > 0;

    String priority = switch (txType) {
      case "withdraw" -> highValue ? "HIGH" : "MEDIUM";
      case "fd", "address" -> "MEDIUM";
      default -> "STANDARD";
    };
    String initialStatus = highValue ? "PENDING_APPROVAL" : "WAITING";

    long seq = Math.max(ticketRepo.countByTokenDay(today) + 1, nextMinSeq[0]);
    nextMinSeq[0] = seq + 1;
    String token = String.format("A-%03d", seq);
    Instant now = Instant.now();

    TransactionTicket ticket = new TransactionTicket();
    ticket.setId(UUID.randomUUID().toString());
    ticket.setToken(token);
    ticket.setTokenDay(today);
    ticket.setBranchCode(req.branchCode().trim());
    ticket.setZoneCode(zoneCode);
    ticket.setTxType(txType);
    ticket.setPriority(priority);
    ticket.setHelpCategory(req.helpCategory());
    ticket.setMessage(BankSecurityUtils.redactLongDigitRuns(req.message()));
    ticket.setAccountId(linkedAccount != null ? linkedAccount.getId() : null);
    ticket.setMaskedAccount(linkedAccount != null
        ? BankSecurityUtils.maskAccount(linkedAccount.getAccountNumber())
        : req.maskedAccount());
    ticket.setCustomerName(linkedAccount != null ? linkedAccount.getHolderName() : req.name());
    ticket.setAmount(req.amount());
    ticket.setFdTenure(req.fdTenure());
    ticket.setNewAddress(pendingNewAddress);
    ticket.setLang(req.lang());
    ticket.setStatus(initialStatus);
    ticket.setOtpVerified(otpVerified);
    ticket.setIdempotencyKey(idempotencyKey != null && !idempotencyKey.isBlank() ? idempotencyKey.trim() : null);
    ticket.setCreatedAt(now);
    ticket.setExpiresAt(now.plusSeconds(2 * 60 * 60L));

    TransactionTicket saved = ticketRepo.saveAndFlush(ticket);
    return new CreateTicketResponse(saved.getId(), saved.getToken(), saved.getStatus(), saved.getPriority());
  }

  @Transactional(readOnly = true)
  public List<TicketViewDto> listTickets(StaffPrincipal actor, String branchFilter) {
    Instant now = Instant.now();
    List<TransactionTicket> rows = (branchFilter != null && !branchFilter.isBlank())
        ? ticketRepo.findActiveByBranchOrdered(now, branchFilter.trim())
        : ticketRepo.findActiveOrdered(now);

    return rows.stream()
        .filter(t -> onboardingService.canActorAccessBranch(actor, t.getBranchCode()))
        .map(this::toDto)
        .toList();
  }

  /**
   * High-value withdrawal Maker-Checker approval: restricted strictly to ADMIN & SUB_MANAGER.
   */
  @Transactional
  public TicketViewDto approveTicket(String ticketId, boolean approve, String remarks, StaffPrincipal actor) {
    if (actor.role() == StaffRole.OFFICER) {
      throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Only Manager or Sub-Manager can approve high-value transactions.");
    }
    TransactionTicket ticket = ticketRepo.findById(ticketId)
        .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Ticket not found."));

    if (!onboardingService.canActorAccessBranch(actor, ticket.getBranchCode())) {
      throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Ticket belongs to another sub-office.");
    }
    if (!"PENDING_APPROVAL".equals(ticket.getStatus())) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "BAD_REQUEST", "Ticket is not awaiting manager approval.");
    }

    ticket.setStatus(approve ? "APPROVED" : "REJECTED");
    ticket.setHandledBy(actor.username());
    ticketRepo.save(ticket);

    auditService.log(actor.username(), actor.role().name(), approve ? "TX_APPROVED" : "TX_REJECTED",
        "TICKET", ticket.getToken(), remarks != null ? remarks : ticket.getTxType());
    return toDto(ticket);
  }

  /**
   * Executes counter settlement (deposits/withdrawals/FD) atomically with ledger entry + SMS receipt.
   */
  @Transactional
  public TicketViewDto serveTicket(String ticketId, StaffPrincipal actor) {
    TransactionTicket ticket = ticketRepo.findByIdForUpdate(ticketId)
        .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Ticket not found."));

    if (!onboardingService.canActorAccessBranch(actor, ticket.getBranchCode())) {
      throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Ticket belongs to another sub-office.");
    }
    if ("SERVED".equals(ticket.getStatus())) {
      return toDto(ticket);
    }
    if ("PENDING_APPROVAL".equals(ticket.getStatus())) {
      throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "High-value ticket must be approved by Manager/Sub-Manager first.");
    }
    if (!"WAITING".equals(ticket.getStatus()) && !"APPROVED".equals(ticket.getStatus())) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_TICKET_STATUS",
          "Ticket cannot be served in status " + ticket.getStatus() + ".");
    }
    Instant now = Instant.now();
    if (ticket.getExpiresAt() == null || !ticket.getExpiresAt().isAfter(now)) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "TICKET_EXPIRED",
          "Ticket has expired and cannot be served.");
    }

    if (ticket.getAccountId() != null && ticket.getAmount() != null && ticket.getAmount().compareTo(BigDecimal.ZERO) > 0) {
      BankAccount account = accountRepo.findByIdForUpdate(ticket.getAccountId())
          .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Account not found."));

      BigDecimal before = account.getBalance();
      BigDecimal amt = ticket.getAmount();
      String today = LocalDate.now(IST).toString();

      if ("deposit".equals(ticket.getTxType())) {
        BigDecimal after = before.add(amt);
        account.setBalance(after);
        accountRepo.save(account);
        saveLedger(account.getId(), ticket.getId(), "CREDIT", amt, before, after,
            "Cash deposit counter slip " + ticket.getToken(), actor.username(), now);
        smsService.sendTransactionAlertSms(account.getMobileNumber(), "Deposited", amt,
            BankSecurityUtils.maskAccount(account.getAccountNumber()), after);
      } else if ("withdraw".equals(ticket.getTxType()) || "fd".equals(ticket.getTxType())) {
        if (before.compareTo(amt) < 0) {
          throw new ApiException(HttpStatus.BAD_REQUEST, "INSUFFICIENT_FUNDS", "Insufficient funds at payout.");
        }
        if ("withdraw".equals(ticket.getTxType())) {
          BigDecimal nextDaily = validateAndNextDailyWithdrawn(account, today, amt);
          account.setDailyWithdrawnDate(today);
          account.setDailyWithdrawn(nextDaily);
        }
        BigDecimal after = before.subtract(amt);
        account.setBalance(after);
        accountRepo.save(account);
        saveLedger(account.getId(), ticket.getId(), "fd".equals(ticket.getTxType()) ? "FD_LOCK" : "DEBIT",
            amt, before, after,
            ("fd".equals(ticket.getTxType()) ? "Fixed Deposit " + (ticket.getFdTenure() != null ? ticket.getFdTenure() : "") : "Cash withdrawal ") + ticket.getToken(),
            actor.username(), now);
        smsService.sendTransactionAlertSms(account.getMobileNumber(),
            "fd".equals(ticket.getTxType()) ? "FD Booked" : "Withdrawn", amt,
            BankSecurityUtils.maskAccount(account.getAccountNumber()), after);
      }
    }

    if ("address".equals(ticket.getTxType())
        && ticket.getAccountId() != null
        && ticket.getNewAddress() != null
        && !ticket.getNewAddress().isBlank()) {
      BankAccount account = accountRepo.findByIdForUpdate(ticket.getAccountId())
          .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Account not found."));
      account.setAddress(ticket.getNewAddress().trim().toUpperCase());
      accountRepo.save(account);
      auditService.log(actor.username(), actor.role().name(), "ADDRESS_UPDATED", "ACCOUNT",
          String.valueOf(account.getId()), "Ticket " + ticket.getToken() + " served");
    }

    ticket.setStatus("SERVED");
    ticket.setHandledBy(actor.username());
    ticketRepo.save(ticket);

    auditService.log(actor.username(), actor.role().name(), "TICKET_SERVED", "TICKET", ticket.getToken(),
        "Type=" + ticket.getTxType());
    return toDto(ticket);
  }

  @Transactional(readOnly = true)
  public List<LedgerEntryDto> listRecentLedger(StaffPrincipal actor) {
    List<LedgerEntry> entries = (actor.role() == StaffRole.ADMIN || "ALL".equalsIgnoreCase(actor.zoneCode()))
        ? ledgerRepo.findTop50ByOrderByCreatedAtDesc()
        : ledgerRepo.findRecentByZoneCode(actor.zoneCode(), PageRequest.of(0, 50));
    return entries.stream()
        .map(l -> new LedgerEntryDto(
            l.getId(), l.getAccountId(), l.getEntryType(), l.getAmount(),
            l.getBalanceBefore(), l.getBalanceAfter(), l.getDescription(), l.getPerformedBy(), l.getCreatedAt()))
        .toList();
  }

  /**
   * Computes today's updated cumulative withdrawal total and rejects payouts exceeding the daily limit.
   */
  private BigDecimal validateAndNextDailyWithdrawn(BankAccount account, String today, BigDecimal amount) {
    BigDecimal withdrawnToday = today.equals(account.getDailyWithdrawnDate())
        ? account.getDailyWithdrawn()
        : BigDecimal.ZERO;
    BigDecimal nextDaily = withdrawnToday.add(amount);
    if (nextDaily.compareTo(properties.banking().dailyWithdrawalLimit()) > 0) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "DAILY_LIMIT_EXCEEDED",
          "Daily withdrawal limit exceeded for this account.");
    }
    return nextDaily;
  }

  private void saveLedger(
      Long accountId, String ticketId, String type, BigDecimal amount,
      BigDecimal before, BigDecimal after, String desc, String actor, Instant now) {
    LedgerEntry entry = new LedgerEntry();
    entry.setAccountId(accountId);
    entry.setTicketId(ticketId);
    entry.setEntryType(type);
    entry.setAmount(amount);
    entry.setBalanceBefore(before);
    entry.setBalanceAfter(after);
    entry.setDescription(desc);
    entry.setPerformedBy(actor);
    entry.setCreatedAt(now);
    ledgerRepo.save(entry);
  }

  private TicketViewDto toDto(TransactionTicket t) {
    return new TicketViewDto(
        t.getId(),
        t.getToken(),
        t.getBranchCode(),
        t.getZoneCode(),
        t.getTxType(),
        t.getPriority(),
        t.getHelpCategory(),
        t.getMessage(),
        t.getMaskedAccount(),
        t.getCustomerName(),
        t.getAmount(),
        t.getFdTenure(),
        t.getLang(),
        TIME_FMT.format(t.getCreatedAt()),
        t.getStatus(),
        t.isOtpVerified(),
        t.getHandledBy());
  }
}
