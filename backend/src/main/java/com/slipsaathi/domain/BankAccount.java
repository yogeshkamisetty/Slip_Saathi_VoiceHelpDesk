package com.slipsaathi.domain;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.Instant;

@Entity
@Table(name = "bank_accounts")
public class BankAccount {
  @Id
  @GeneratedValue(strategy = GenerationType.IDENTITY)
  private Long id;

  @Column(name = "bank_code", nullable = false, length = 32)
  private String bankCode;

  @Column(name = "account_number", nullable = false, unique = true, length = 20)
  private String accountNumber;

  @Column(name = "mobile_number", nullable = false, unique = true, length = 15)
  private String mobileNumber;

  @Column(name = "holder_name", nullable = false, length = 120)
  private String holderName;

  @Column(name = "date_of_birth", length = 20)
  private String dateOfBirth;

  @Column(nullable = false, length = 300)
  private String address;

  @Column(name = "kyc_id_type", nullable = false, length = 32)
  private String kycIdType;

  @Column(name = "kyc_id_last4", nullable = false, length = 8)
  private String kycIdLast4;

  @Column(name = "account_type", nullable = false, length = 32)
  private String accountType;

  @Column(nullable = false, precision = 14, scale = 2)
  private BigDecimal balance = BigDecimal.ZERO;

  @Column(name = "daily_withdrawn", nullable = false, precision = 14, scale = 2)
  private BigDecimal dailyWithdrawn = BigDecimal.ZERO;

  @Column(name = "daily_withdrawn_date", length = 12)
  private String dailyWithdrawnDate;

  @Column(name = "preferred_lang", nullable = false, length = 8)
  private String preferredLang = "te";

  @Column(nullable = false, length = 32)
  private String status;

  @Column(name = "kyc_status", nullable = false, length = 24)
  private String kycStatus;

  @Column(name = "verified_by", length = 64)
  private String verifiedBy;

  @Column(name = "verified_at")
  private Instant verifiedAt;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Version
  private Long version = 0L;

  public Long getId() { return id; }
  public String getBankCode() { return bankCode; }
  public void setBankCode(String bankCode) { this.bankCode = bankCode; }
  public String getAccountNumber() { return accountNumber; }
  public void setAccountNumber(String accountNumber) { this.accountNumber = accountNumber; }
  public String getMobileNumber() { return mobileNumber; }
  public void setMobileNumber(String mobileNumber) { this.mobileNumber = mobileNumber; }
  public String getHolderName() { return holderName; }
  public void setHolderName(String holderName) { this.holderName = holderName; }
  public String getDateOfBirth() { return dateOfBirth; }
  public void setDateOfBirth(String dateOfBirth) { this.dateOfBirth = dateOfBirth; }
  public String getAddress() { return address; }
  public void setAddress(String address) { this.address = address; }
  public String getKycIdType() { return kycIdType; }
  public void setKycIdType(String kycIdType) { this.kycIdType = kycIdType; }
  public String getKycIdLast4() { return kycIdLast4; }
  public void setKycIdLast4(String kycIdLast4) { this.kycIdLast4 = kycIdLast4; }
  public String getAccountType() { return accountType; }
  public void setAccountType(String accountType) { this.accountType = accountType; }
  public BigDecimal getBalance() { return balance; }
  public void setBalance(BigDecimal balance) { this.balance = balance; }
  public BigDecimal getDailyWithdrawn() { return dailyWithdrawn; }
  public void setDailyWithdrawn(BigDecimal dailyWithdrawn) { this.dailyWithdrawn = dailyWithdrawn; }
  public String getDailyWithdrawnDate() { return dailyWithdrawnDate; }
  public void setDailyWithdrawnDate(String dailyWithdrawnDate) { this.dailyWithdrawnDate = dailyWithdrawnDate; }
  public String getPreferredLang() { return preferredLang; }
  public void setPreferredLang(String preferredLang) { this.preferredLang = preferredLang; }
  public String getStatus() { return status; }
  public void setStatus(String status) { this.status = status; }
  public String getKycStatus() { return kycStatus; }
  public void setKycStatus(String kycStatus) { this.kycStatus = kycStatus; }
  public String getVerifiedBy() { return verifiedBy; }
  public void setVerifiedBy(String verifiedBy) { this.verifiedBy = verifiedBy; }
  public Instant getVerifiedAt() { return verifiedAt; }
  public void setVerifiedAt(Instant verifiedAt) { this.verifiedAt = verifiedAt; }
  public Instant getCreatedAt() { return createdAt; }
  public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
  public Long getVersion() { return version; }
}
