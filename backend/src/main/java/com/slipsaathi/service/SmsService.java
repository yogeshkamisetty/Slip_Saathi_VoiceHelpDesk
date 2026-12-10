package com.slipsaathi.service;

import com.slipsaathi.config.AppProperties;
import com.slipsaathi.domain.SmsNotification;
import com.slipsaathi.dto.StaffDtos.SmsNotificationDto;
import com.slipsaathi.repository.SmsNotificationRepository;
import com.slipsaathi.security.BankSecurityUtils;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import org.springframework.stereotype.Service;

@Service
public class SmsService {
  private final SmsNotificationRepository smsRepo;
  private final AppProperties properties;

  public SmsService(SmsNotificationRepository smsRepo, AppProperties properties) {
    this.smsRepo = smsRepo;
    this.properties = properties;
  }

  public void sendOtpSms(String mobile, String otp, String purpose) {
    String msg = String.format(
        "Slip Saathi Bank OTP for %s: %s. Valid for 5 mins. NEVER share this OTP with anyone.",
        purpose, otp);
    dispatchSms(mobile, "OTP", msg);
  }

  public void sendRegistrationReceivedSms(String mobile, String branchName, String maskedAccount) {
    String msg = String.format(
        "Thank you for registering with %s. Ref A/C %s is pending Manager/Sub-Manager KYC verification.",
        branchName, maskedAccount);
    dispatchSms(mobile, "KYC_PENDING", msg);
  }

  public void sendAccountVerifiedSms(String mobile, String maskedAccount, String branchName) {
    String msg = String.format(
        "VERIFIED: Your Grameen Sahakari Bank account %s (%s) is now ACTIVE! You can now access all banking services.",
        maskedAccount, branchName);
    dispatchSms(mobile, "KYC_VERIFIED", msg);
  }

  public void sendAccountRejectedSms(String mobile, String branchName, String reason) {
    String msg = String.format(
        "Your account application at %s requires attention: %s. Please contact branch staff.",
        branchName, (reason == null || reason.isBlank()) ? "KYC details mismatch" : reason);
    dispatchSms(mobile, "KYC_REJECTED", msg);
  }

  public void sendTransactionAlertSms(
      String mobile,
      String actionLabel,
      BigDecimal amount,
      String maskedAccount,
      BigDecimal newBalance) {
    String amtText = amount != null ? "Rs " + amount.stripTrailingZeros().toPlainString() : "";
    String balText = newBalance != null ? " Available Bal: Rs " + newBalance.stripTrailingZeros().toPlainString() : "";
    String msg = String.format("Alert: %s %s for A/C %s.%s - Grameen Sahakari Bank", actionLabel, amtText, maskedAccount, balText);
    dispatchSms(mobile, "TX_ALERT", msg);
  }

  private void dispatchSms(String rawMobile, String category, String message) {
    String mobile = BankSecurityUtils.normalizeMobile(rawMobile);
    SmsNotification note = new SmsNotification();
    note.setMobileNumber(mobile);
    note.setMaskedMobile(BankSecurityUtils.maskMobile(mobile));
    note.setCategory(category);
    note.setMessage(message);
    note.setDeliveryStatus(properties.sms().isDemoMode() ? "SENT_DEMO" : "SENT_GATEWAY");
    note.setCreatedAt(Instant.now());
    smsRepo.save(note);
  }

  public List<SmsNotificationDto> listForDemoMobile(String rawMobile) {
    String mobile = BankSecurityUtils.normalizeMobile(rawMobile);
    List<SmsNotification> rows = (mobile == null || mobile.isBlank())
        ? smsRepo.findTop20ByOrderByCreatedAtDesc()
        : smsRepo.findTop15ByMobileNumberOrderByCreatedAtDesc(mobile);
    return rows.stream()
        .map(r -> new SmsNotificationDto(
            r.getId(), r.getMaskedMobile(), r.getCategory(), r.getMessage(), r.getDeliveryStatus(), r.getCreatedAt()))
        .toList();
  }
}
