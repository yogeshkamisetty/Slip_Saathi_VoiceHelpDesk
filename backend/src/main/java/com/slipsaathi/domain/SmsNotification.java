package com.slipsaathi.domain;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "notifications")
public class SmsNotification {
  @Id
  @GeneratedValue(strategy = GenerationType.IDENTITY)
  private Long id;

  @Column(name = "mobile_number", nullable = false, length = 15)
  private String mobileNumber;

  @Column(name = "masked_mobile", nullable = false, length = 20)
  private String maskedMobile;

  @Column(nullable = false, length = 32)
  private String category;

  @Column(nullable = false, length = 400)
  private String message;

  @Column(name = "delivery_status", nullable = false, length = 24)
  private String deliveryStatus;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  public Long getId() { return id; }
  public String getMobileNumber() { return mobileNumber; }
  public void setMobileNumber(String mobileNumber) { this.mobileNumber = mobileNumber; }
  public String getMaskedMobile() { return maskedMobile; }
  public void setMaskedMobile(String maskedMobile) { this.maskedMobile = maskedMobile; }
  public String getCategory() { return category; }
  public void setCategory(String category) { this.category = category; }
  public String getMessage() { return message; }
  public void setMessage(String message) { this.message = message; }
  public String getDeliveryStatus() { return deliveryStatus; }
  public void setDeliveryStatus(String deliveryStatus) { this.deliveryStatus = deliveryStatus; }
  public Instant getCreatedAt() { return createdAt; }
  public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
