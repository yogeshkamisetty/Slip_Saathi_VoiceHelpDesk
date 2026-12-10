package com.slipsaathi;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.slipsaathi.domain.BankAccount;
import com.slipsaathi.domain.SmsNotification;
import com.slipsaathi.domain.StaffRole;
import com.slipsaathi.domain.TransactionTicket;
import com.slipsaathi.repository.*;
import com.slipsaathi.security.StaffPrincipal;
import com.slipsaathi.service.OnboardingService;
import jakarta.servlet.http.Cookie;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.support.TransactionTemplate;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class SlipSaathiBankingTests {

  @Autowired private MockMvc mockMvc;
  @Autowired private ObjectMapper objectMapper;
  @Autowired private BankBranchRepository bankRepo;
  @Autowired private StaffUserRepository staffRepo;
  @Autowired private BankAccountRepository accountRepo;
  @Autowired private SmsNotificationRepository smsRepo;
  @Autowired private LedgerEntryRepository ledgerRepo;
  @Autowired private TransactionTicketRepository ticketRepo;
  @Autowired private TransactionTemplate transactionTemplate;
  @Autowired private OnboardingService onboardingService;

  private Cookie loginAs(String username, String password) throws Exception {
    return loginAsFromIp(username, password, "127.0.0.1");
  }

  private Cookie loginAsFromIp(String username, String password, String remoteIp) throws Exception {
    MvcResult res = mockMvc.perform(post("/api/auth/login")
            .with(req -> {
              req.setRemoteAddr(remoteIp);
              return req;
            })
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"username\":\"" + username + "\",\"password\":\"" + password + "\"}"))
        .andExpect(status().isOk())
        .andReturn();
    return res.getResponse().getCookie("SLIP_SAATHI_SESSION");
  }

  private String extractLastOtpForMobile(String mobile) {
    List<SmsNotification> msgs = smsRepo.findTop15ByMobileNumberOrderByCreatedAtDesc(mobile);
    for (SmsNotification m : msgs) {
      if ("OTP".equals(m.getCategory())) {
        Matcher matcher = Pattern.compile("\\b(\\d{6})\\b").matcher(m.getMessage());
        if (matcher.find()) {
          return matcher.group(1);
        }
      }
    }
    throw new IllegalStateException("No OTP found in SMS notifications for " + mobile);
  }

  @Test
  void seedsSingleBankWithTwoSubOfficesFiveStaffAndNineAccounts() throws Exception {
    assertThat(bankRepo.findByActiveTrueOrderByCodeAsc()).hasSize(2);
    assertThat(staffRepo.count()).isEqualTo(5);
    assertThat(accountRepo.count()).isGreaterThanOrEqualTo(9);

    mockMvc.perform(get("/api/health"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.ok").value(true))
        .andExpect(jsonPath("$.features.passbook").value(false))
        .andExpect(jsonPath("$.demoSmsMode").value("demo"));

    // Customer lookup by 10-digit mobile returns masked identity without balance
    mockMvc.perform(post("/api/kiosk/lookup")
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"identifier\":\"9848011223\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.maskedAccount").value("XXXX XXXX 4521"))
        .andExpect(jsonPath("$.bankCode").value("GSB-0142"))
        .andExpect(jsonPath("$.status").value("ACTIVE"))
        .andExpect(jsonPath("$.balance").doesNotExist());

    // Customer lookup by 12-digit account number also matches
    mockMvc.perform(post("/api/kiosk/lookup")
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"identifier\":\"123456784521\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.maskedMobile").value("XXXXXX1223"));
  }

  @Test
  void onboardingVerificationWorkflowAndZoneRbacWithSmsAlert() throws Exception {
    // 1. New user applies online without staff login
    MvcResult regRes = mockMvc.perform(post("/api/onboarding/register")
            .contentType(MediaType.APPLICATION_JSON)
            .content("""
                {
                  "bankCode": "GSB-0142",
                  "holderName": "KAVITHA RANI",
                  "mobileNumber": "9876543210",
                  "dateOfBirth": "1990-05-12",
                  "address": "12-4 MARKET ROAD, RAMPUR 522001",
                  "kycIdType": "AADHAAR",
                  "kycIdLast4": "8899",
                  "accountType": "SAVINGS",
                  "initialDeposit": 2500.00,
                  "preferredLang": "te"
                }
                """))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.status").value("PENDING_VERIFICATION"))
        .andReturn();

    long accountId = objectMapper.readTree(regRes.getResponse().getContentAsString()).get("accountId").asLong();

    // Duplicate mobile registration rejected
    mockMvc.perform(post("/api/onboarding/register")
            .contentType(MediaType.APPLICATION_JSON)
            .content("""
                {
                  "bankCode": "GSB-0142",
                  "holderName": "DUPLICATE USER",
                  "mobileNumber": "9876543210",
                  "address": "12-4 ROAD, RAMPUR",
                  "kycIdType": "AADHAAR",
                  "kycIdLast4": "1111",
                  "accountType": "SAVINGS",
                  "initialDeposit": 1000.00,
                  "preferredLang": "en"
                }
                """))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.error").value("DUPLICATE_MOBILE"));

    // Officer cannot verify KYC (403)
    Cookie officer1 = loginAs("officer.counter1", "Officer1@123");
    mockMvc.perform(post("/api/staff/accounts/" + accountId + "/verify")
            .cookie(officer1)
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"approve\":true,\"remarks\":\"Trying\"}"))
        .andExpect(status().isForbidden());

    // Sub-Manager of OFFICE_2 cannot verify Rampur (OFFICE_1) account (403)
    Cookie subMgr2 = loginAs("submgr.office2", "SubMgr2@123");
    mockMvc.perform(post("/api/staff/accounts/" + accountId + "/verify")
            .cookie(subMgr2)
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"approve\":true,\"remarks\":\"Wrong office\"}"))
        .andExpect(status().isForbidden());

    // Sub-Manager of OFFICE_1 verifies -> account ACTIVE + VERIFIED SMS sent!
    Cookie subMgr1 = loginAs("submgr.office1", "SubMgr1@123");
    mockMvc.perform(post("/api/staff/accounts/" + accountId + "/verify")
            .cookie(subMgr1)
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"approve\":true,\"remarks\":\"KYC documents verified\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("ACTIVE"))
        .andExpect(jsonPath("$.kycStatus").value("VERIFIED"));

    List<SmsNotification> smsList = smsRepo.findTop15ByMobileNumberOrderByCreatedAtDesc("9876543210");
    assertThat(smsList).anyMatch(s -> "KYC_VERIFIED".equals(s.getCategory()) && s.getMessage().contains("VERIFIED"));
  }

  @Test
  void enforcesOtpHighValueMakerCheckerAndAtomicLedger() throws Exception {
    BankAccount savitri = accountRepo.findByAccountNumber("123456784521").orElseThrow();
    BigDecimal initialBalance = savitri.getBalance(); // 85,000.00

    // 1. Unverified withdrawal fails with 403 OTP_REQUIRED
    mockMvc.perform(post("/api/tickets")
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"branchCode\":\"GSB-0142\",\"type\":\"withdraw\",\"accountId\":" + savitri.getId()
                + ",\"amount\":5000,\"lang\":\"te\"}"))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.error").value("OTP_REQUIRED"));

    // 2. Send OTP -> verify with wrong OTP -> verify with real OTP
    MvcResult otpSendRes = mockMvc.perform(post("/api/otp/send")
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"accountId\":" + savitri.getId() + ",\"purpose\":\"WITHDRAW\"}"))
        .andExpect(status().isOk())
        .andReturn();
    String challengeId = objectMapper.readTree(otpSendRes.getResponse().getContentAsString()).get("challengeId").asText();

    mockMvc.perform(post("/api/otp/verify")
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"challengeId\":\"" + challengeId + "\",\"otp\":\"000000\"}"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.error").value("OTP_INVALID"));

    String realOtp = extractLastOtpForMobile(savitri.getMobileNumber());
    MvcResult otpOk = mockMvc.perform(post("/api/otp/verify")
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"challengeId\":\"" + challengeId + "\",\"otp\":\"" + realOtp + "\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.verified").value(true))
        .andReturn();
    String verificationToken = objectMapper.readTree(otpOk.getResponse().getContentAsString()).get("verificationToken").asText();

    // 3. High-value withdrawal (60,000 > 50,000 threshold) enters PENDING_APPROVAL HIGH priority
    MvcResult hvTicket = mockMvc.perform(post("/api/tickets")
            .header("Idempotency-Key", "idem-hv-1")
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"branchCode\":\"GSB-0142\",\"type\":\"withdraw\",\"accountId\":" + savitri.getId()
                + ",\"amount\":60000,\"otpVerificationToken\":\"" + verificationToken + "\",\"lang\":\"te\"}"))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.status").value("PENDING_APPROVAL"))
        .andExpect(jsonPath("$.priority").value("HIGH"))
        .andReturn();
    JsonNode hvJson = objectMapper.readTree(hvTicket.getResponse().getContentAsString());
    String ticketId = hvJson.get("id").asText();

    // Reusing same OTP token fails!
    mockMvc.perform(post("/api/tickets")
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"branchCode\":\"GSB-0142\",\"type\":\"withdraw\",\"accountId\":" + savitri.getId()
                + ",\"amount\":1000,\"otpVerificationToken\":\"" + verificationToken + "\",\"lang\":\"te\"}"))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.error").value("OTP_EXPIRED"));

    // Officer cannot serve or approve PENDING_APPROVAL ticket
    Cookie officer1 = loginAs("officer.counter1", "Officer1@123");
    mockMvc.perform(post("/api/staff/tickets/" + ticketId + "/serve").cookie(officer1))
        .andExpect(status().isForbidden());
    mockMvc.perform(post("/api/staff/tickets/" + ticketId + "/approve")
            .cookie(officer1)
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"approve\":true}"))
        .andExpect(status().isForbidden());

    // Admin Bank Manager approves -> Officer serves payout -> Balance decremented atomically!
    Cookie admin = loginAs("manager.admin", "Manager@123");
    mockMvc.perform(post("/api/staff/tickets/" + ticketId + "/approve")
            .cookie(admin)
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"approve\":true,\"remarks\":\"Verified high-value payout\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("APPROVED"));

    mockMvc.perform(post("/api/staff/tickets/" + ticketId + "/serve").cookie(officer1))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("SERVED"));

    BankAccount reloaded = accountRepo.findById(savitri.getId()).orElseThrow();
    assertThat(reloaded.getBalance()).isEqualByComparingTo(initialBalance.subtract(new BigDecimal("60000")));
    assertThat(ledgerRepo.findTop20ByAccountIdOrderByCreatedAtDesc(savitri.getId())).isNotEmpty();
  }

  private String obtainOtpVerificationToken(BankAccount account, String purpose, String remoteIp) throws Exception {
    MvcResult otpSendRes = mockMvc.perform(post("/api/otp/send")
            .with(req -> {
              req.setRemoteAddr(remoteIp);
              return req;
            })
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"accountId\":" + account.getId() + ",\"purpose\":\"" + purpose + "\"}"))
        .andExpect(status().isOk())
        .andReturn();
    String challengeId = objectMapper.readTree(otpSendRes.getResponse().getContentAsString()).get("challengeId").asText();
    String realOtp = extractLastOtpForMobile(account.getMobileNumber());
    MvcResult otpOk = mockMvc.perform(post("/api/otp/verify")
            .with(req -> {
              req.setRemoteAddr(remoteIp);
              return req;
            })
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"challengeId\":\"" + challengeId + "\",\"otp\":\"" + realOtp + "\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.verified").value(true))
        .andReturn();
    return objectMapper.readTree(otpOk.getResponse().getContentAsString()).get("verificationToken").asText();
  }

  @Test
  void refusesRejectedAndExpiredTicketsWhileServedReturnsUnchanged() throws Exception {
    String clientIp = "10.0.1.1";
    BankAccount ramesh = accountRepo.findByAccountNumber("123456781102").orElseThrow();
    BigDecimal initialBalance = ramesh.getBalance();
    Cookie admin = loginAsFromIp("manager.admin", "Manager@123", clientIp);
    Cookie officer1 = loginAsFromIp("officer.counter1", "Officer1@123", clientIp);

    // 1. High-value withdrawal rejected by manager must not be payable at counter
    String rejectToken = obtainOtpVerificationToken(ramesh, "WITHDRAW", clientIp);
    MvcResult rejectedCreate = mockMvc.perform(post("/api/tickets")
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"branchCode\":\"GSB-0142\",\"type\":\"withdraw\",\"accountId\":" + ramesh.getId()
                + ",\"amount\":60000,\"otpVerificationToken\":\"" + rejectToken + "\",\"lang\":\"hi\"}"))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.status").value("PENDING_APPROVAL"))
        .andReturn();
    String rejectedTicketId = objectMapper.readTree(rejectedCreate.getResponse().getContentAsString()).get("id").asText();

    mockMvc.perform(post("/api/staff/tickets/" + rejectedTicketId + "/approve")
            .cookie(admin)
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"approve\":false,\"remarks\":\"Signature mismatch\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("REJECTED"));

    mockMvc.perform(post("/api/staff/tickets/" + rejectedTicketId + "/serve").cookie(officer1))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.error").value("INVALID_TICKET_STATUS"));

    assertThat(accountRepo.findById(ramesh.getId()).orElseThrow().getBalance())
        .isEqualByComparingTo(initialBalance);

    // 2. Expired WAITING withdrawal must be refused with balance unchanged
    String expiredToken = obtainOtpVerificationToken(ramesh, "WITHDRAW", clientIp);
    MvcResult expiredCreate = mockMvc.perform(post("/api/tickets")
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"branchCode\":\"GSB-0142\",\"type\":\"withdraw\",\"accountId\":" + ramesh.getId()
                + ",\"amount\":5000,\"otpVerificationToken\":\"" + expiredToken + "\",\"lang\":\"hi\"}"))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.status").value("WAITING"))
        .andReturn();
    String expiredTicketId = objectMapper.readTree(expiredCreate.getResponse().getContentAsString()).get("id").asText();

    TransactionTicket expiredTicket = ticketRepo.findById(expiredTicketId).orElseThrow();
    expiredTicket.setExpiresAt(Instant.now().minusSeconds(60));
    ticketRepo.save(expiredTicket);

    mockMvc.perform(post("/api/staff/tickets/" + expiredTicketId + "/serve").cookie(officer1))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.error").value("TICKET_EXPIRED"));

    assertThat(accountRepo.findById(ramesh.getId()).orElseThrow().getBalance())
        .isEqualByComparingTo(initialBalance);

    // 3. Already SERVED ticket returns unchanged without applying a second transaction
    MvcResult depositCreate = mockMvc.perform(post("/api/tickets")
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"branchCode\":\"GSB-0142\",\"type\":\"deposit\",\"accountId\":" + ramesh.getId()
                + ",\"amount\":1000,\"lang\":\"hi\"}"))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.status").value("WAITING"))
        .andReturn();
    String depositTicketId = objectMapper.readTree(depositCreate.getResponse().getContentAsString()).get("id").asText();

    mockMvc.perform(post("/api/staff/tickets/" + depositTicketId + "/serve").cookie(officer1))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("SERVED"));

    BigDecimal afterDeposit = initialBalance.add(new BigDecimal("1000"));
    assertThat(accountRepo.findById(ramesh.getId()).orElseThrow().getBalance())
        .isEqualByComparingTo(afterDeposit);

    mockMvc.perform(post("/api/staff/tickets/" + depositTicketId + "/serve").cookie(officer1))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("SERVED"));

    assertThat(accountRepo.findById(ramesh.getId()).orElseThrow().getBalance())
        .isEqualByComparingTo(afterDeposit);
  }

  private String createWithdrawalTicket(BankAccount account, String branchCode, int amount, String lang, String remoteIp)
      throws Exception {
    String token = obtainOtpVerificationToken(account, "WITHDRAW", remoteIp);
    MvcResult res = mockMvc.perform(post("/api/tickets")
            .with(req -> {
              req.setRemoteAddr(remoteIp);
              return req;
            })
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"branchCode\":\"" + branchCode + "\",\"type\":\"withdraw\",\"accountId\":" + account.getId()
                + ",\"amount\":" + amount + ",\"otpVerificationToken\":\"" + token + "\",\"lang\":\"" + lang + "\"}"))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.status").value("WAITING"))
        .andReturn();
    return objectMapper.readTree(res.getResponse().getContentAsString()).get("id").asText();
  }

  @Test
  void enforcesDailyWithdrawalLimitAtServeTime() throws Exception {
    String clientIp = "10.0.1.2";
    BankAccount srinivas = accountRepo.findByAccountNumber("123456783306").orElseThrow();
    BigDecimal initialBalance = srinivas.getBalance(); // 285,000.00
    Cookie subMgr2 = loginAsFromIp("submgr.office2", "SubMgr2@123", clientIp);

    // Create three tickets (50k + 50k + 40k) before any are served
    String t1 = createWithdrawalTicket(srinivas, "GSB-0143", 50000, "en", clientIp);
    String t2 = createWithdrawalTicket(srinivas, "GSB-0143", 50000, "en", clientIp);
    String t3 = createWithdrawalTicket(srinivas, "GSB-0143", 40000, "en", clientIp);

    mockMvc.perform(post("/api/staff/tickets/" + t1 + "/serve")
            .with(req -> { req.setRemoteAddr(clientIp); return req; })
            .cookie(subMgr2))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("SERVED"));

    mockMvc.perform(post("/api/staff/tickets/" + t2 + "/serve")
            .with(req -> { req.setRemoteAddr(clientIp); return req; })
            .cookie(subMgr2))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("SERVED"));

    mockMvc.perform(post("/api/staff/tickets/" + t3 + "/serve")
            .with(req -> { req.setRemoteAddr(clientIp); return req; })
            .cookie(subMgr2))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.error").value("DAILY_LIMIT_EXCEEDED"));

    BankAccount reloaded = accountRepo.findById(srinivas.getId()).orElseThrow();
    assertThat(reloaded.getBalance()).isEqualByComparingTo(initialBalance.subtract(new BigDecimal("100000")));
    assertThat(reloaded.getDailyWithdrawn()).isEqualByComparingTo(new BigDecimal("100000"));
    assertThat(ticketRepo.findById(t3).orElseThrow().getStatus()).isEqualTo("WAITING");
  }

  @Test
  void requiresStaffLoginForDemoSmsInbox() throws Exception {
    String clientIp = "10.0.1.3";
    mockMvc.perform(get("/api/demo/sms")
            .with(req -> {
              req.setRemoteAddr(clientIp);
              return req;
            }))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.error").value("UNAUTHORIZED"));

    Cookie officer = loginAsFromIp("officer.counter1", "Officer1@123", clientIp);
    mockMvc.perform(get("/api/demo/sms")
            .with(req -> {
              req.setRemoteAddr(clientIp);
              return req;
            })
            .cookie(officer))
        .andExpect(status().isOk());
  }

  @Test
  void concurrentServeRequestsForSameTicketDebitOnlyOnce() throws Exception {
    String clientIp = "10.0.1.4";
    BankAccount sita = accountRepo.findByAccountNumber("123456784408").orElseThrow();
    BigDecimal initialBalance = sita.getBalance(); // 64,000.00
    Cookie subMgr2 = loginAsFromIp("submgr.office2", "SubMgr2@123", clientIp);

    String ticketId = createWithdrawalTicket(sita, "GSB-0143", 10000, "te", clientIp);
    int ledgerCountBefore = ledgerRepo.findTop20ByAccountIdOrderByCreatedAtDesc(sita.getId()).size();

    CountDownLatch threadsEntered = new CountDownLatch(2);
    ExecutorService pool = Executors.newFixedThreadPool(2);
    try {
      List<Future<Integer>> futures = new java.util.ArrayList<>();
      transactionTemplate.executeWithoutResult(_status -> {
        accountRepo.findByIdForUpdate(sita.getId()).orElseThrow();
        for (int i = 0; i < 2; i++) {
          futures.add(pool.submit(() -> {
            threadsEntered.countDown();
            return mockMvc.perform(post("/api/staff/tickets/" + ticketId + "/serve")
                    .with(req -> {
                      req.setRemoteAddr(clientIp);
                      return req;
                    })
                    .cookie(subMgr2))
                .andReturn()
                .getResponse()
                .getStatus();
          }));
        }
        try {
          assertThat(threadsEntered.await(5, TimeUnit.SECONDS)).isTrue();
          Thread.sleep(150);
        } catch (InterruptedException e) {
          Thread.currentThread().interrupt();
          throw new IllegalStateException(e);
        }
      });

      for (Future<Integer> future : futures) {
        assertThat(future.get(5, TimeUnit.SECONDS)).isEqualTo(200);
      }
    } finally {
      pool.shutdownNow();
    }

    BankAccount reloaded = accountRepo.findById(sita.getId()).orElseThrow();
    assertThat(reloaded.getBalance()).isEqualByComparingTo(initialBalance.subtract(new BigDecimal("10000")));
    assertThat(ledgerRepo.findTop20ByAccountIdOrderByCreatedAtDesc(sita.getId()))
        .hasSize(ledgerCountBefore + 1);
  }

  @Test
  void duplicateTokenCannotBeSavedAndCreateTicketRetriesOnConflict() throws Exception {
    Instant now = Instant.now();
    TransactionTicket first = new TransactionTicket();
    first.setId(UUID.randomUUID().toString());
    first.setToken("A-001");
    first.setTokenDay("2026-01-01");
    first.setBranchCode("GSB-0142");
    first.setZoneCode("OFFICE_1");
    first.setTxType("help");
    first.setPriority("STANDARD");
    first.setLang("en");
    first.setStatus("WAITING");
    first.setCreatedAt(now);
    first.setExpiresAt(now.plusSeconds(3600));
    ticketRepo.saveAndFlush(first);

    TransactionTicket duplicate = new TransactionTicket();
    duplicate.setId(UUID.randomUUID().toString());
    duplicate.setToken("A-001");
    duplicate.setTokenDay("2026-01-01");
    duplicate.setBranchCode("GSB-0142");
    duplicate.setZoneCode("OFFICE_1");
    duplicate.setTxType("help");
    duplicate.setPriority("STANDARD");
    duplicate.setLang("en");
    duplicate.setStatus("WAITING");
    duplicate.setCreatedAt(now);
    duplicate.setExpiresAt(now.plusSeconds(3600));

    assertThatThrownBy(() -> ticketRepo.saveAndFlush(duplicate))
        .isInstanceOf(DataIntegrityViolationException.class);

    // Seed a token one ahead of today's count so count+1 collides and forces createTicket to retry
    String today = LocalDate.now(ZoneId.of("Asia/Kolkata")).toString();
    long countBefore = ticketRepo.countByTokenDay(today);
    String collidingToken = String.format("A-%03d", countBefore + 2);

    TransactionTicket ahead = new TransactionTicket();
    ahead.setId(UUID.randomUUID().toString());
    ahead.setToken(collidingToken);
    ahead.setTokenDay(today);
    ahead.setBranchCode("GSB-0142");
    ahead.setZoneCode("OFFICE_1");
    ahead.setTxType("help");
    ahead.setPriority("STANDARD");
    ahead.setLang("en");
    ahead.setStatus("WAITING");
    ahead.setCreatedAt(now);
    ahead.setExpiresAt(now.plusSeconds(3600));
    ticketRepo.saveAndFlush(ahead);

    MvcResult created = mockMvc.perform(post("/api/tickets")
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"branchCode\":\"GSB-0142\",\"type\":\"help\",\"helpCategory\":\"GENERAL\",\"lang\":\"en\"}"))
        .andExpect(status().isCreated())
        .andReturn();

    String assignedId = objectMapper.readTree(created.getResponse().getContentAsString()).get("id").asText();
    String assignedToken = objectMapper.readTree(created.getResponse().getContentAsString()).get("token").asText();
    assertThat(assignedToken).isNotEqualTo(collidingToken);
    assertThat(assignedToken).isEqualTo(String.format("A-%03d", countBefore + 3));

    // Clean up synthetic test tickets so today's token sequence stays contiguous for sibling tests
    ticketRepo.deleteById(assignedId);
    ticketRepo.deleteById(ahead.getId());
    ticketRepo.deleteById(first.getId());
  }

  @Test
  void addressChangeAppliesOnlyWhenStaffServesTicket() throws Exception {
    String clientIp = "10.0.1.5";
    BankAccount nageswara = accountRepo.findByAccountNumber("123456785510").orElseThrow();
    String originalAddress = nageswara.getAddress();
    String updatedAddress = "99-1 NEW COLONY, TENALI 522201";

    String token = obtainOtpVerificationToken(nageswara, "ADDRESS_CHANGE", clientIp);
    MvcResult created = mockMvc.perform(post("/api/tickets")
            .with(req -> {
              req.setRemoteAddr(clientIp);
              return req;
            })
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"branchCode\":\"GSB-0143\",\"type\":\"address\",\"accountId\":" + nageswara.getId()
                + ",\"newAddress\":\"" + updatedAddress + "\",\"otpVerificationToken\":\"" + token + "\",\"lang\":\"te\"}"))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.status").value("WAITING"))
        .andReturn();
    String ticketId = objectMapper.readTree(created.getResponse().getContentAsString()).get("id").asText();

    // Address must remain unchanged before staff serves the ticket
    assertThat(accountRepo.findById(nageswara.getId()).orElseThrow().getAddress())
        .isEqualTo(originalAddress);

    Cookie subMgr2 = loginAsFromIp("submgr.office2", "SubMgr2@123", clientIp);
    mockMvc.perform(post("/api/staff/tickets/" + ticketId + "/serve")
            .with(req -> {
              req.setRemoteAddr(clientIp);
              return req;
            })
            .cookie(subMgr2))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("SERVED"));

    assertThat(accountRepo.findById(nageswara.getId()).orElseThrow().getAddress())
        .isEqualTo(updatedAddress);
  }

  @Test
  void subManagerSeesOwnOfficeLedgerOnlyAndUnknownBranchIsRefused() throws Exception {
    String clientIp = "10.0.1.6";
    BankAccount office1Acc = accountRepo.findByAccountNumber("123456784521").orElseThrow();
    BankAccount office2Acc = accountRepo.findByAccountNumber("123456783306").orElseThrow();

    Cookie subMgr1 = loginAsFromIp("submgr.office1", "SubMgr1@123", clientIp);
    MvcResult ledger1 = mockMvc.perform(get("/api/staff/ledger")
            .with(req -> {
              req.setRemoteAddr(clientIp);
              return req;
            })
            .cookie(subMgr1))
        .andExpect(status().isOk())
        .andReturn();
    JsonNode entries1 = objectMapper.readTree(ledger1.getResponse().getContentAsString());
    List<Long> accountIds1 = new java.util.ArrayList<>();
    for (JsonNode row : entries1) {
      accountIds1.add(row.get("accountId").asLong());
    }
    assertThat(accountIds1).contains(office1Acc.getId());
    assertThat(accountIds1).doesNotContain(office2Acc.getId());

    // Unknown branch is refused at ticket creation and in branch access check
    mockMvc.perform(post("/api/tickets")
            .with(req -> {
              req.setRemoteAddr(clientIp);
              return req;
            })
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"branchCode\":\"UNKNOWN-999\",\"type\":\"help\",\"helpCategory\":\"GENERAL\",\"lang\":\"en\"}"))
        .andExpect(status().isBadRequest());

    StaffPrincipal subMgr1Principal = new StaffPrincipal("submgr.office1", StaffRole.SUB_MANAGER, "OFFICE_1", "Sub-Manager 1");
    assertThat(onboardingService.canActorAccessBranch(subMgr1Principal, "UNKNOWN-999")).isFalse();
  }

  @Test
  void enforcesAdminBoundariesBruteForceLockoutAndGeminiFallback() throws Exception {
    Cookie officer = loginAs("officer.counter1", "Officer1@123");
    Cookie subMgr = loginAs("submgr.office1", "SubMgr1@123");
    Cookie admin = loginAs("manager.admin", "Manager@123");

    // Admin endpoints blocked for Officer and Sub-Manager
    mockMvc.perform(get("/api/admin/staff").cookie(officer)).andExpect(status().isForbidden());
    mockMvc.perform(get("/api/admin/audit-logs").cookie(subMgr)).andExpect(status().isForbidden());
    mockMvc.perform(get("/api/admin/staff").cookie(admin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.length()").value(5));

    // Brute force lockout on officer.counter2 after 5 failed attempts
    for (int i = 0; i < 5; i++) {
      mockMvc.perform(post("/api/auth/login")
              .contentType(MediaType.APPLICATION_JSON)
              .content("{\"username\":\"officer.counter2\",\"password\":\"WrongPass\"}"))
          .andExpect(status().isUnauthorized());
    }
    mockMvc.perform(post("/api/auth/login")
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"username\":\"officer.counter2\",\"password\":\"Officer2@123\"}"))
        .andExpect(status().isLocked())
        .andExpect(jsonPath("$.error").value("ACCOUNT_LOCKED"));

    // Gemini disabled returns 503 KEY_NOT_SET cleanly
    mockMvc.perform(post("/api/passbook")
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"imageBase64\":\"ZmFrZQ==\",\"mimeType\":\"image/jpeg\"}"))
        .andExpect(status().isServiceUnavailable())
        .andExpect(jsonPath("$.error").value("KEY_NOT_SET"));
  }
}
