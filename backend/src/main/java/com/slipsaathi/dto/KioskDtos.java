package com.slipsaathi.dto;

import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.util.Map;

public final class KioskDtos {
  private KioskDtos() {}

  public record HealthResponse(boolean ok, Features features, String demoSmsMode) {
    public record Features(boolean passbook, boolean cloudVoice) {}
  }

  public record BankBranchDto(
      String code,
      String name,
      String branchName,
      String city,
      String ifscPrefix,
      String zoneCode,
      int accountLength
  ) {}

  public record AccountLookupRequest(
      @NotBlank @Size(min = 10, max = 20) String identifier
  ) {}

  /**
   * Pre-OTP lookup returns strictly masked details (never full balance or unmasked PII).
   */
  public record AccountLookupResponse(
      Long accountId,
      String bankCode,
      String bankName,
      String branchName,
      String maskedAccount,
      String maskedName,
      String maskedMobile,
      String status,
      String kycStatus,
      String preferredLang
  ) {}

  public record NewAccountRequest(
      @NotBlank @Size(max = 32) String bankCode,
      @NotBlank @Size(min = 2, max = 120) String holderName,
      @NotBlank @Pattern(regexp = "^[6-9]\\d{9}$", message = "Valid 10-digit Indian mobile number required") String mobileNumber,
      @Size(max = 20) String dateOfBirth,
      @NotBlank @Size(min = 6, max = 300) String address,
      @NotBlank @Pattern(regexp = "^(AADHAAR|VOTER_ID|PAN)$") String kycIdType,
      @NotBlank @Pattern(regexp = "^[A-Za-z0-9]{4}$") String kycIdLast4,
      @NotBlank @Pattern(regexp = "^(SAVINGS|JAN_DHAN)$") String accountType,
      @NotNull @DecimalMin("0.00") @DecimalMax("100000.00") BigDecimal initialDeposit,
      @Pattern(regexp = "^(en|hi|te|ta)$") String preferredLang
  ) {}

  public record NewAccountResponse(
      Long accountId,
      String bankCode,
      String bankName,
      String branchName,
      String maskedAccount,
      String maskedMobile,
      String status,
      String kycStatus,
      String message
  ) {}

  public record OtpSendRequest(
      @NotNull Long accountId,
      @NotBlank @Pattern(regexp = "^(WITHDRAW|FD|ADDRESS_CHANGE|ACCOUNT_LOGIN|BALANCE)$") String purpose
  ) {}

  public record OtpSendResponse(
      String challengeId,
      String maskedMobile,
      int expiresInSeconds,
      String purpose
  ) {}

  public record OtpVerifyRequest(
      @NotBlank String challengeId,
      @NotBlank @Pattern(regexp = "^\\d{6}$") String otp
  ) {}

  public record OtpVerifyResponse(
      boolean verified,
      String verificationToken,
      BigDecimal availableBalance,
      String holderName,
      String currentAddress
  ) {}

  public record CreateTicketRequest(
      @NotBlank @Size(max = 64) String branchCode,
      @NotBlank @Pattern(regexp = "^(deposit|withdraw|fd|address|help)$") String type,
      @Size(max = 64) String helpCategory,
      @Size(max = 500) String message,
      @Size(max = 64) String maskedAccount,
      @Size(max = 120) String name,
      @DecimalMin("0") @DecimalMax("100000000") BigDecimal amount,
      @Size(max = 32) String fdTenure,
      @Size(max = 300) String newAddress,
      Long accountId,
      @Size(max = 128) String otpVerificationToken,
      @NotBlank @Pattern(regexp = "^(en|hi|te|ta)$") String lang
  ) {}

  public record CreateTicketResponse(
      String id,
      String token,
      String status,
      String priority
  ) {}

  public record MetricsEventRequest(
      @NotBlank @Pattern(regexp = "^(completed|abandoned|staff_called)$") String event,
      @NotBlank @Pattern(regexp = "^(en|hi|te|ta)$") String lang,
      @NotBlank @Pattern(regexp = "^(voice|test)$") String mode,
      @Min(0) @Max(86400) double seconds,
      @Min(0) @Max(1000) int retries,
      boolean usedPassbook
  ) {}

  public record MetricsSummaryResponse(
      int slipsToday,
      int avgSeconds,
      int retries,
      int staffCalls,
      Map<String, Integer> byLang
  ) {}

  public record PassbookScanRequest(
      @NotBlank @Size(max = 8388608) String imageBase64,
      @NotBlank @Pattern(regexp = "^image/jpeg$") String mimeType
  ) {}

  public record PassbookScanResponse(
      String accountNumber,
      String name,
      String ifsc,
      String bankName,
      double confidence
  ) {}

  public record SpeakRequest(
      @NotBlank @Size(max = 200) String text,
      @NotBlank @Pattern(regexp = "^(en|hi|te|ta)$") String lang
  ) {}
}
