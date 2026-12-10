package com.slipsaathi.service;

import com.slipsaathi.domain.*;
import com.slipsaathi.dto.KioskDtos.*;
import com.slipsaathi.dto.StaffDtos.AccountApplicationDto;
import com.slipsaathi.exception.ApiException;
import com.slipsaathi.repository.BankAccountRepository;
import com.slipsaathi.repository.BankBranchRepository;
import com.slipsaathi.repository.LedgerEntryRepository;
import com.slipsaathi.security.BankSecurityUtils;
import com.slipsaathi.security.StaffPrincipal;
import java.math.BigDecimal;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class OnboardingService {
  private static final SecureRandom RANDOM = new SecureRandom();

  private final BankAccountRepository accountRepo;
  private final BankBranchRepository bankRepo;
  private final LedgerEntryRepository ledgerRepo;
  private final SmsService smsService;
  private final AuditService auditService;

  public OnboardingService(
      BankAccountRepository accountRepo,
      BankBranchRepository bankRepo,
      LedgerEntryRepository ledgerRepo,
      SmsService smsService,
      AuditService auditService) {
    this.accountRepo = accountRepo;
    this.bankRepo = bankRepo;
    this.ledgerRepo = ledgerRepo;
    this.smsService = smsService;
    this.auditService = auditService;
  }

  @Transactional(readOnly = true)
  public List<BankBranchDto> listActiveBranches() {
    return bankRepo.findByActiveTrueOrderByCodeAsc().stream()
        .map(b -> new BankBranchDto(
            b.getCode(), b.getName(), b.getBranchName(), b.getCity(),
            b.getIfscPrefix(), b.getZoneCode(), b.getAccountLength()))
        .toList();
  }

  /**
   * Finds customer account by either unique mobile number (10 digits) or unique account number.
   * Returns strictly masked profile details (full name/balance withheld until OTP verification).
   */
  @Transactional(readOnly = true)
  public AccountLookupResponse lookupByIdentifier(String rawIdentifier) {
    String clean = BankSecurityUtils.normalizeDigits(rawIdentifier);
    Optional<BankAccount> found = Optional.empty();

    String mobileCandidate = BankSecurityUtils.normalizeMobile(rawIdentifier);
    if (mobileCandidate.length() == 10) {
      found = accountRepo.findByMobileNumber(mobileCandidate);
    }
    if (found.isEmpty() && clean.length() >= 9 && clean.length() <= 18) {
      found = accountRepo.findByAccountNumber(clean);
    }

    BankAccount account = found.orElseThrow(() -> new ApiException(
        HttpStatus.NOT_FOUND, "NOT_FOUND", "No bank account found for that account or mobile number."));

    BankBranch branch = bankRepo.findByCode(account.getBankCode()).orElse(null);

    return new AccountLookupResponse(
        account.getId(),
        account.getBankCode(),
        branch != null ? branch.getName() : "Grameen Sahakari Bank",
        branch != null ? branch.getBranchName() : account.getBankCode(),
        BankSecurityUtils.maskAccount(account.getAccountNumber()),
        BankSecurityUtils.maskHolderName(account.getHolderName()),
        BankSecurityUtils.maskMobile(account.getMobileNumber()),
        account.getStatus(),
        account.getKycStatus(),
        account.getPreferredLang());
  }

  @Transactional
  public NewAccountResponse registerNewCustomer(NewAccountRequest req) {
    String mobile = BankSecurityUtils.normalizeMobile(req.mobileNumber());
    if (accountRepo.existsByMobileNumber(mobile)) {
      throw new ApiException(HttpStatus.CONFLICT, "DUPLICATE_MOBILE",
          "An account is already registered with this mobile number. Use Existing User Lookup instead.");
    }

    BankBranch branch = bankRepo.findByCode(req.bankCode().trim())
        .filter(BankBranch::isActive)
        .orElseThrow(() -> new ApiException(HttpStatus.BAD_REQUEST, "BAD_REQUEST", "Selected branch does not exist."));

    String generatedAccNo = generateUniqueAccountNumber(branch.getCode());
    Instant now = Instant.now();

    BankAccount account = new BankAccount();
    account.setBankCode(branch.getCode());
    account.setAccountNumber(generatedAccNo);
    account.setMobileNumber(mobile);
    account.setHolderName(req.holderName().trim().toUpperCase());
    account.setDateOfBirth(req.dateOfBirth() != null ? req.dateOfBirth().trim() : null);
    account.setAddress(req.address().trim().toUpperCase());
    account.setKycIdType(req.kycIdType().trim());
    account.setKycIdLast4(req.kycIdLast4().trim().toUpperCase());
    account.setAccountType(req.accountType().trim());
    account.setBalance(req.initialDeposit() != null ? req.initialDeposit() : BigDecimal.ZERO);
    account.setDailyWithdrawn(BigDecimal.ZERO);
    account.setPreferredLang(req.preferredLang() != null ? req.preferredLang() : "te");
    account.setStatus("PENDING_VERIFICATION");
    account.setKycStatus("PENDING");
    account.setCreatedAt(now);

    BankAccount saved = accountRepo.save(account);
    String maskedAcc = BankSecurityUtils.maskAccount(saved.getAccountNumber());

    auditService.log("KIOSK_USER", "CUSTOMER", "ACCOUNT_APPLIED", "ACCOUNT", String.valueOf(saved.getId()),
        "Branch=" + branch.getCode() + ", Type=" + saved.getAccountType());

    smsService.sendRegistrationReceivedSms(mobile, branch.getName() + " (" + branch.getBranchName() + ")", maskedAcc);

    return new NewAccountResponse(
        saved.getId(),
        branch.getCode(),
        branch.getName(),
        branch.getBranchName(),
        maskedAcc,
        BankSecurityUtils.maskMobile(mobile),
        saved.getStatus(),
        saved.getKycStatus(),
        "Application sent to Manager & Sub-Manager for KYC verification. You will receive an SMS once verified.");
  }

  @Transactional(readOnly = true)
  public List<AccountApplicationDto> listAccountsForStaff(StaffPrincipal actor, String statusFilter) {
    List<BankAccount> all = (statusFilter != null && !statusFilter.isBlank())
        ? accountRepo.findByStatusOrderByCreatedAtDesc(statusFilter.trim())
        : accountRepo.findAllByOrderByIdAsc();

    return all.stream()
        .filter(acc -> canActorAccessBranch(actor, acc.getBankCode()))
        .map(acc -> new AccountApplicationDto(
            acc.getId(),
            acc.getBankCode(),
            BankSecurityUtils.maskAccount(acc.getAccountNumber()),
            BankSecurityUtils.maskMobile(acc.getMobileNumber()),
            acc.getHolderName(),
            acc.getAccountType(),
            acc.getKycIdType(),
            acc.getKycIdLast4(),
            acc.getAddress(),
            acc.getBalance(),
            acc.getStatus(),
            acc.getKycStatus(),
            acc.getVerifiedBy(),
            acc.getCreatedAt()))
        .toList();
  }

  @Transactional
  public AccountApplicationDto verifyOrRejectAccount(
      Long accountId,
      boolean approve,
      String remarks,
      StaffPrincipal actor) {
    if (actor.role() == StaffRole.OFFICER) {
      throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Only Managers and Sub-Managers can verify KYC accounts.");
    }

    BankAccount account = accountRepo.findByIdForUpdate(accountId)
        .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Account not found."));

    if (!canActorAccessBranch(actor, account.getBankCode())) {
      throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "This application belongs to another Sub-Office.");
    }

    BankBranch branch = bankRepo.findByCode(account.getBankCode()).orElse(null);
    String branchLabel = branch != null ? branch.getBranchName() : account.getBankCode();
    Instant now = Instant.now();

    if (approve) {
      account.setStatus("ACTIVE");
      account.setKycStatus("VERIFIED");
      account.setVerifiedBy(actor.username());
      account.setVerifiedAt(now);
      accountRepo.save(account);

      if (account.getBalance().compareTo(BigDecimal.ZERO) > 0) {
        LedgerEntry opening = new LedgerEntry();
        opening.setAccountId(account.getId());
        opening.setEntryType("CREDIT");
        opening.setAmount(account.getBalance());
        opening.setBalanceBefore(BigDecimal.ZERO);
        opening.setBalanceAfter(account.getBalance());
        opening.setDescription("Initial KYC-verified opening deposit");
        opening.setPerformedBy(actor.username());
        opening.setCreatedAt(now);
        ledgerRepo.save(opening);
      }

      auditService.log(actor.username(), actor.role().name(), "KYC_VERIFIED", "ACCOUNT", String.valueOf(account.getId()),
          "Approved account " + BankSecurityUtils.maskAccount(account.getAccountNumber()));
      smsService.sendAccountVerifiedSms(account.getMobileNumber(), BankSecurityUtils.maskAccount(account.getAccountNumber()), branchLabel);
    } else {
      account.setStatus("REJECTED");
      account.setKycStatus("REJECTED");
      account.setVerifiedBy(actor.username());
      account.setVerifiedAt(now);
      accountRepo.save(account);

      auditService.log(actor.username(), actor.role().name(), "KYC_REJECTED", "ACCOUNT", String.valueOf(account.getId()),
          "Rejected: " + (remarks != null ? remarks : "KYC mismatch"));
      smsService.sendAccountRejectedSms(account.getMobileNumber(), branchLabel, remarks);
    }

    return new AccountApplicationDto(
        account.getId(),
        account.getBankCode(),
        BankSecurityUtils.maskAccount(account.getAccountNumber()),
        BankSecurityUtils.maskMobile(account.getMobileNumber()),
        account.getHolderName(),
        account.getAccountType(),
        account.getKycIdType(),
        account.getKycIdLast4(),
        account.getAddress(),
        account.getBalance(),
        account.getStatus(),
        account.getKycStatus(),
        account.getVerifiedBy(),
        account.getCreatedAt());
  }

  public boolean canActorAccessBranch(StaffPrincipal actor, String bankCode) {
    if (actor.role() == StaffRole.ADMIN || "ALL".equalsIgnoreCase(actor.zoneCode())) {
      return true;
    }
    if (bankCode == null || bankCode.isBlank()) {
      return false;
    }
    return bankRepo.findByCode(bankCode.trim())
        .filter(BankBranch::isActive)
        .map(b -> b.getZoneCode().equalsIgnoreCase(actor.zoneCode()))
        .orElse(false);
  }

  private String generateUniqueAccountNumber(String branchCode) {
    String prefix = "GSB-0143".equalsIgnoreCase(branchCode) ? "12345679" : "12345678";
    for (int i = 0; i < 20; i++) {
      String candidate = prefix + String.format("%04d", 1000 + RANDOM.nextInt(9000));
      if (!accountRepo.existsByAccountNumber(candidate)) {
        return candidate;
      }
    }
    throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "INTERNAL_ERROR", "Could not allocate account number.");
  }
}
