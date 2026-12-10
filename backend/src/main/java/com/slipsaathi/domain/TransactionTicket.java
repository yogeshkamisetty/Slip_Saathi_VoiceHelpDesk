package com.slipsaathi.domain;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.Instant;

@Entity
@Table(
    name = "transaction_tickets",
    uniqueConstraints = @UniqueConstraint(name = "uq_tickets_token_day_token", columnNames = {"token_day", "token"}))
public class TransactionTicket {
  @Id
  @Column(length = 36)
  private String id;

  @Column(nullable = false, length = 16)
  private String token;

  @Column(name = "token_day", nullable = false, length = 12)
  private String tokenDay;

  @Column(name = "branch_code", nullable = false, length = 32)
  private String branchCode;

  @Column(name = "zone_code", nullable = false, length = 16)
  private String zoneCode;

  @Column(name = "tx_type", nullable = false, length = 24)
  private String txType;

  @Column(nullable = false, length = 16)
  private String priority;

  @Column(name = "help_category", length = 64)
  private String helpCategory;

  @Column(length = 500)
  private String message;

  @Column(name = "account_id")
  private Long accountId;

  @Column(name = "masked_account", length = 32)
  private String maskedAccount;

  @Column(name = "customer_name", length = 120)
  private String customerName;

  @Column(precision = 14, scale = 2)
  private BigDecimal amount;

  @Column(name = "fd_tenure", length = 32)
  private String fdTenure;

  @Column(name = "new_address", length = 300)
  private String newAddress;

  @Column(nullable = false, length = 8)
  private String lang;

  @Column(nullable = false, length = 24)
  private String status;

  @Column(name = "otp_verified", nullable = false)
  private boolean otpVerified = false;

  @Column(name = "idempotency_key", unique = true, length = 80)
  private String idempotencyKey;

  @Column(name = "handled_by", length = 64)
  private String handledBy;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "expires_at", nullable = false)
  private Instant expiresAt;

  public String getId() { return id; }
  public void setId(String id) { this.id = id; }
  public String getToken() { return token; }
  public void setToken(String token) { this.token = token; }
  public String getTokenDay() { return tokenDay; }
  public void setTokenDay(String tokenDay) { this.tokenDay = tokenDay; }
  public String getBranchCode() { return branchCode; }
  public void setBranchCode(String branchCode) { this.branchCode = branchCode; }
  public String getZoneCode() { return zoneCode; }
  public void setZoneCode(String zoneCode) { this.zoneCode = zoneCode; }
  public String getTxType() { return txType; }
  public void setTxType(String txType) { this.txType = txType; }
  public String getPriority() { return priority; }
  public void setPriority(String priority) { this.priority = priority; }
  public String getHelpCategory() { return helpCategory; }
  public void setHelpCategory(String helpCategory) { this.helpCategory = helpCategory; }
  public String getMessage() { return message; }
  public void setMessage(String message) { this.message = message; }
  public Long getAccountId() { return accountId; }
  public void setAccountId(Long accountId) { this.accountId = accountId; }
  public String getMaskedAccount() { return maskedAccount; }
  public void setMaskedAccount(String maskedAccount) { this.maskedAccount = maskedAccount; }
  public String getCustomerName() { return customerName; }
  public void setCustomerName(String customerName) { this.customerName = customerName; }
  public BigDecimal getAmount() { return amount; }
  public void setAmount(BigDecimal amount) { this.amount = amount; }
  public String getFdTenure() { return fdTenure; }
  public void setFdTenure(String fdTenure) { this.fdTenure = fdTenure; }
  public String getNewAddress() { return newAddress; }
  public void setNewAddress(String newAddress) { this.newAddress = newAddress; }
  public String getLang() { return lang; }
  public void setLang(String lang) { this.lang = lang; }
  public String getStatus() { return status; }
  public void setStatus(String status) { this.status = status; }
  public boolean isOtpVerified() { return otpVerified; }
  public void setOtpVerified(boolean otpVerified) { this.otpVerified = otpVerified; }
  public String getIdempotencyKey() { return idempotencyKey; }
  public void setIdempotencyKey(String idempotencyKey) { this.idempotencyKey = idempotencyKey; }
  public String getHandledBy() { return handledBy; }
  public void setHandledBy(String handledBy) { this.handledBy = handledBy; }
  public Instant getCreatedAt() { return createdAt; }
  public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
  public Instant getExpiresAt() { return expiresAt; }
  public void setExpiresAt(Instant expiresAt) { this.expiresAt = expiresAt; }
}
