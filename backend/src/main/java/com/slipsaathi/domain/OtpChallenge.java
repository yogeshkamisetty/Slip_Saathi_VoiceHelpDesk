package com.slipsaathi.domain;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "otp_challenges")
public class OtpChallenge {
  @Id
  @Column(length = 36)
  private String id;

  @Column(name = "mobile_number", nullable = false, length = 15)
  private String mobileNumber;

  @Column(name = "account_id")
  private Long accountId;

  @Column(nullable = false, length = 32)
  private String purpose;

  @Column(name = "otp_hash", nullable = false, length = 128)
  private String otpHash;

  @Column(nullable = false, length = 64)
  private String salt;

  @Column(nullable = false)
  private int attempts = 0;

  @Column(nullable = false)
  private boolean verified = false;

  @Column(nullable = false)
  private boolean consumed = false;

  @Column(name = "verification_token", length = 64)
  private String verificationToken;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "expires_at", nullable = false)
  private Instant expiresAt;

  public String getId() { return id; }
  public void setId(String id) { this.id = id; }
  public String getMobileNumber() { return mobileNumber; }
  public void setMobileNumber(String mobileNumber) { this.mobileNumber = mobileNumber; }
  public Long getAccountId() { return accountId; }
  public void setAccountId(Long accountId) { this.accountId = accountId; }
  public String getPurpose() { return purpose; }
  public void setPurpose(String purpose) { this.purpose = purpose; }
  public String getOtpHash() { return otpHash; }
  public void setOtpHash(String otpHash) { this.otpHash = otpHash; }
  public String getSalt() { return salt; }
  public void setSalt(String salt) { this.salt = salt; }
  public int getAttempts() { return attempts; }
  public void setAttempts(int attempts) { this.attempts = attempts; }
  public boolean isVerified() { return verified; }
  public void setVerified(boolean verified) { this.verified = verified; }
  public boolean isConsumed() { return consumed; }
  public void setConsumed(boolean consumed) { this.consumed = consumed; }
  public String getVerificationToken() { return verificationToken; }
  public void setVerificationToken(String verificationToken) { this.verificationToken = verificationToken; }
  public Instant getCreatedAt() { return createdAt; }
  public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
  public Instant getExpiresAt() { return expiresAt; }
  public void setExpiresAt(Instant expiresAt) { this.expiresAt = expiresAt; }
}
