package com.slipsaathi.domain;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.Instant;

@Entity
@Table(name = "ledger_entries")
public class LedgerEntry {
  @Id
  @GeneratedValue(strategy = GenerationType.IDENTITY)
  private Long id;

  @Column(name = "account_id", nullable = false)
  private Long accountId;

  @Column(name = "ticket_id", length = 36)
  private String ticketId;

  @Column(name = "entry_type", nullable = false, length = 16)
  private String entryType;

  @Column(nullable = false, precision = 14, scale = 2)
  private BigDecimal amount;

  @Column(name = "balance_before", nullable = false, precision = 14, scale = 2)
  private BigDecimal balanceBefore;

  @Column(name = "balance_after", nullable = false, precision = 14, scale = 2)
  private BigDecimal balanceAfter;

  @Column(nullable = false, length = 200)
  private String description;

  @Column(name = "performed_by", nullable = false, length = 64)
  private String performedBy;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  public Long getId() { return id; }
  public Long getAccountId() { return accountId; }
  public void setAccountId(Long accountId) { this.accountId = accountId; }
  public String getTicketId() { return ticketId; }
  public void setTicketId(String ticketId) { this.ticketId = ticketId; }
  public String getEntryType() { return entryType; }
  public void setEntryType(String entryType) { this.entryType = entryType; }
  public BigDecimal getAmount() { return amount; }
  public void setAmount(BigDecimal amount) { this.amount = amount; }
  public BigDecimal getBalanceBefore() { return balanceBefore; }
  public void setBalanceBefore(BigDecimal balanceBefore) { this.balanceBefore = balanceBefore; }
  public BigDecimal getBalanceAfter() { return balanceAfter; }
  public void setBalanceAfter(BigDecimal balanceAfter) { this.balanceAfter = balanceAfter; }
  public String getDescription() { return description; }
  public void setDescription(String description) { this.description = description; }
  public String getPerformedBy() { return performedBy; }
  public void setPerformedBy(String performedBy) { this.performedBy = performedBy; }
  public Instant getCreatedAt() { return createdAt; }
  public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
