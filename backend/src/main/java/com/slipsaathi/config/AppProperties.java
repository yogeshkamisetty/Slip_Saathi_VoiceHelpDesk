package com.slipsaathi.config;

import java.math.BigDecimal;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app")
public record AppProperties(
    Security security,
    Banking banking,
    Sms sms,
    Gemini gemini
) {
  public record Security(
      String jwtSecret,
      long jwtExpirationMinutes,
      boolean cookieSecure,
      String corsOrigins,
      int maxFailedLogins,
      int lockoutMinutes
  ) {}

  public record Banking(
      BigDecimal highValueApprovalThreshold,
      BigDecimal dailyWithdrawalLimit,
      int otpExpirySeconds,
      int otpMaxAttempts,
      int otpCooldownSeconds
  ) {}

  public record Sms(String mode) {
    public boolean isDemoMode() {
      return "demo".equalsIgnoreCase(mode);
    }
  }

  public record Gemini(String apiKey, String model, String ttsModel) {
    public boolean isEnabled() {
      return apiKey != null && !apiKey.isBlank();
    }
  }
}
