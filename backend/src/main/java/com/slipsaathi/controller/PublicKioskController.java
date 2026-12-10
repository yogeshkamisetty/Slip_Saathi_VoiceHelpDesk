package com.slipsaathi.controller;

import com.slipsaathi.config.AppProperties;
import com.slipsaathi.dto.KioskDtos.*;
import com.slipsaathi.dto.StaffDtos.SmsNotificationDto;
import com.slipsaathi.exception.ApiException;
import com.slipsaathi.service.*;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class PublicKioskController {
  private final OnboardingService onboardingService;
  private final OtpService otpService;
  private final TransactionService transactionService;
  private final MetricsService metricsService;
  private final GeminiService geminiService;
  private final SmsService smsService;
  private final AppProperties properties;

  public PublicKioskController(
      OnboardingService onboardingService,
      OtpService otpService,
      TransactionService transactionService,
      MetricsService metricsService,
      GeminiService geminiService,
      SmsService smsService,
      AppProperties properties) {
    this.onboardingService = onboardingService;
    this.otpService = otpService;
    this.transactionService = transactionService;
    this.metricsService = metricsService;
    this.geminiService = geminiService;
    this.smsService = smsService;
    this.properties = properties;
  }

  @GetMapping("/health")
  public HealthResponse health(HttpServletResponse response) {
    response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
    boolean aiEnabled = geminiService.isEnabled();
    return new HealthResponse(
        true,
        new HealthResponse.Features(aiEnabled, aiEnabled),
        properties.sms().mode());
  }

  @GetMapping("/banks")
  public List<BankBranchDto> listBanks() {
    return onboardingService.listActiveBranches();
  }

  @PostMapping("/kiosk/lookup")
  public AccountLookupResponse lookupCustomer(
      @Valid @RequestBody AccountLookupRequest req,
      HttpServletResponse response) {
    response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
    return onboardingService.lookupByIdentifier(req.identifier());
  }

  @PostMapping("/onboarding/register")
  public ResponseEntity<NewAccountResponse> registerCustomer(
      @Valid @RequestBody NewAccountRequest req,
      HttpServletResponse response) {
    response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
    return ResponseEntity.status(HttpStatus.CREATED).body(onboardingService.registerNewCustomer(req));
  }

  @PostMapping("/otp/send")
  public OtpSendResponse sendOtp(
      @Valid @RequestBody OtpSendRequest req,
      HttpServletResponse response) {
    response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
    return otpService.sendOtp(req.accountId(), req.purpose());
  }

  @PostMapping("/otp/verify")
  public OtpVerifyResponse verifyOtp(
      @Valid @RequestBody OtpVerifyRequest req,
      HttpServletResponse response) {
    response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
    return otpService.verifyOtp(req.challengeId(), req.otp());
  }

  @PostMapping("/tickets")
  public ResponseEntity<CreateTicketResponse> createTicket(
      @Valid @RequestBody CreateTicketRequest req,
      @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
      HttpServletResponse response) {
    response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
    return ResponseEntity.status(HttpStatus.CREATED)
        .body(transactionService.createTicket(req, idempotencyKey));
  }

  @PostMapping("/metrics")
  public ResponseEntity<Void> postMetrics(@Valid @RequestBody MetricsEventRequest req) {
    metricsService.recordMetric(req);
    return ResponseEntity.noContent().build();
  }

  @PostMapping("/passbook")
  public PassbookScanResponse scanPassbook(
      @Valid @RequestBody PassbookScanRequest req,
      HttpServletResponse response) {
    response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
    return geminiService.readPassbook(req.imageBase64());
  }

  @PostMapping("/speak")
  public ResponseEntity<byte[]> speak(
      @Valid @RequestBody SpeakRequest req,
      HttpServletResponse response) {
    response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
    byte[] wav = geminiService.synthesizeSpeech(req.text(), req.lang());
    return ResponseEntity.ok()
        .contentType(MediaType.parseMediaType("audio/wav"))
        .body(wav);
  }

  @GetMapping("/demo/sms")
  @PreAuthorize("hasAnyRole('ADMIN', 'SUB_MANAGER', 'OFFICER')")
  public List<SmsNotificationDto> getDemoSmsInbox(
      @RequestParam(value = "mobile", required = false) String mobile,
      HttpServletResponse response) {
    if (!properties.sms().isDemoMode()) {
      throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Demo SMS inbox is disabled in production.");
    }
    response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
    return smsService.listForDemoMobile(mobile);
  }
}
