package com.slipsaathi.service;

import com.slipsaathi.config.AppProperties;
import com.slipsaathi.domain.BankAccount;
import com.slipsaathi.domain.OtpChallenge;
import com.slipsaathi.dto.KioskDtos.OtpSendResponse;
import com.slipsaathi.dto.KioskDtos.OtpVerifyResponse;
import com.slipsaathi.exception.ApiException;
import com.slipsaathi.repository.BankAccountRepository;
import com.slipsaathi.repository.OtpChallengeRepository;
import com.slipsaathi.security.BankSecurityUtils;
import java.time.Instant;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class OtpService {
  private final OtpChallengeRepository otpRepo;
  private final BankAccountRepository accountRepo;
  private final SmsService smsService;
  private final AppProperties properties;

  public OtpService(
      OtpChallengeRepository otpRepo,
      BankAccountRepository accountRepo,
      SmsService smsService,
      AppProperties properties) {
    this.otpRepo = otpRepo;
    this.accountRepo = accountRepo;
    this.smsService = smsService;
    this.properties = properties;
  }

  @Transactional
  public OtpSendResponse sendOtp(Long accountId, String purpose) {
    BankAccount account = accountRepo.findById(accountId)
        .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Account not found."));

    if (!"ACTIVE".equals(account.getStatus())) {
      throw new ApiException(HttpStatus.FORBIDDEN, "ACCOUNT_NOT_ACTIVE", "Account must be KYC verified before OTP transactions.");
    }

    Instant now = Instant.now();
    otpRepo.findTopByMobileNumberOrderByCreatedAtDesc(account.getMobileNumber()).ifPresent(prev -> {
      long sinceSeconds = now.getEpochSecond() - prev.getCreatedAt().getEpochSecond();
      if (!prev.isConsumed() && sinceSeconds < 5) {
        throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "BUSY", "Please wait a few seconds before requesting another OTP.");
      }
    });

    long recentCount = otpRepo.countByMobileNumberAndCreatedAtAfter(account.getMobileNumber(), now.minusSeconds(600));
    if (recentCount >= 8) {
      throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "BUSY", "Maximum OTP limit reached. Try again later.");
    }

    String rawOtp = BankSecurityUtils.generateOtp6Digits();
    String salt = BankSecurityUtils.generateRandomHex(16);
    String otpHash = BankSecurityUtils.sha256Hex(salt, rawOtp);

    OtpChallenge challenge = new OtpChallenge();
    challenge.setId(UUID.randomUUID().toString());
    challenge.setMobileNumber(account.getMobileNumber());
    challenge.setAccountId(account.getId());
    challenge.setPurpose(purpose);
    challenge.setSalt(salt);
    challenge.setOtpHash(otpHash);
    challenge.setAttempts(0);
    challenge.setVerified(false);
    challenge.setConsumed(false);
    challenge.setCreatedAt(now);
    challenge.setExpiresAt(now.plusSeconds(properties.banking().otpExpirySeconds()));
    otpRepo.save(challenge);

    smsService.sendOtpSms(account.getMobileNumber(), rawOtp, purpose);

    return new OtpSendResponse(
        challenge.getId(),
        BankSecurityUtils.maskMobile(account.getMobileNumber()),
        properties.banking().otpExpirySeconds(),
        purpose);
  }

  @Transactional(noRollbackFor = ApiException.class)
  public OtpVerifyResponse verifyOtp(String challengeId, String submittedOtp) {
    OtpChallenge challenge = otpRepo.findById(challengeId)
        .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "OTP_INVALID", "OTP session not found."));

    Instant now = Instant.now();
    if (challenge.isConsumed()) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "OTP_INVALID", "This OTP has already been used.");
    }
    if (challenge.getExpiresAt().isBefore(now)) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "OTP_EXPIRED", "OTP expired. Please request a new one.");
    }
    if (challenge.getAttempts() >= properties.banking().otpMaxAttempts()) {
      throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "OTP_LOCKED", "Too many wrong OTP attempts.");
    }

    String computed = BankSecurityUtils.sha256Hex(challenge.getSalt(), submittedOtp.trim());
    if (!BankSecurityUtils.constantTimeEquals(challenge.getOtpHash(), computed)) {
      int nextAttempts = challenge.getAttempts() + 1;
      challenge.setAttempts(nextAttempts);
      otpRepo.save(challenge);
      if (nextAttempts >= properties.banking().otpMaxAttempts()) {
        throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "OTP_LOCKED", "Maximum OTP attempts exceeded.");
      }
      throw new ApiException(HttpStatus.BAD_REQUEST, "OTP_INVALID", "Incorrect OTP. Please try again.");
    }

    String verificationToken = BankSecurityUtils.generateRandomHex(24);
    challenge.setVerified(true);
    challenge.setVerificationToken(verificationToken);
    // Keep verified window valid for 5 mins to finalize the slip
    challenge.setExpiresAt(now.plusSeconds(300));
    otpRepo.save(challenge);

    BankAccount account = accountRepo.findById(challenge.getAccountId())
        .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Account not found."));

    return new OtpVerifyResponse(
        true,
        verificationToken,
        account.getBalance(),
        account.getHolderName(),
        account.getAddress());
  }

  @Transactional
  public void consumeVerificationToken(String token, Long expectedAccountId) {
    if (token == null || token.isBlank()) {
      throw new ApiException(HttpStatus.FORBIDDEN, "OTP_REQUIRED", "Mobile OTP verification is required for this transaction.");
    }
    OtpChallenge challenge = otpRepo.findByVerificationToken(token)
        .orElseThrow(() -> new ApiException(HttpStatus.FORBIDDEN, "OTP_INVALID", "Invalid or unknown OTP verification token."));

    if (!challenge.isVerified() || challenge.isConsumed() || challenge.getExpiresAt().isBefore(Instant.now())) {
      throw new ApiException(HttpStatus.FORBIDDEN, "OTP_EXPIRED", "OTP verification expired or already used.");
    }
    if (expectedAccountId != null && !expectedAccountId.equals(challenge.getAccountId())) {
      throw new ApiException(HttpStatus.FORBIDDEN, "OTP_INVALID", "OTP token does not match the target account.");
    }
    challenge.setConsumed(true);
    otpRepo.save(challenge);
  }
}
