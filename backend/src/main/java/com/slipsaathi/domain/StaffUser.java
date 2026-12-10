package com.slipsaathi.domain;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "staff_users")
public class StaffUser {
  @Id
  @GeneratedValue(strategy = GenerationType.IDENTITY)
  private Long id;

  @Column(nullable = false, unique = true, length = 64)
  private String username;

  @Column(name = "password_hash", nullable = false, length = 120)
  private String passwordHash;

  @Column(name = "full_name", nullable = false, length = 120)
  private String fullName;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false, length = 24)
  private StaffRole role;

  @Column(name = "zone_code", nullable = false, length = 16)
  private String zoneCode;

  @Column(nullable = false)
  private boolean active = true;

  @Column(name = "failed_attempts", nullable = false)
  private int failedAttempts = 0;

  @Column(name = "locked_until")
  private Instant lockedUntil;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  public Long getId() { return id; }
  public String getUsername() { return username; }
  public void setUsername(String username) { this.username = username; }
  public String getPasswordHash() { return passwordHash; }
  public void setPasswordHash(String passwordHash) { this.passwordHash = passwordHash; }
  public String getFullName() { return fullName; }
  public void setFullName(String fullName) { this.fullName = fullName; }
  public StaffRole getRole() { return role; }
  public void setRole(StaffRole role) { this.role = role; }
  public String getZoneCode() { return zoneCode; }
  public void setZoneCode(String zoneCode) { this.zoneCode = zoneCode; }
  public boolean isActive() { return active; }
  public void setActive(boolean active) { this.active = active; }
  public int getFailedAttempts() { return failedAttempts; }
  public void setFailedAttempts(int failedAttempts) { this.failedAttempts = failedAttempts; }
  public Instant getLockedUntil() { return lockedUntil; }
  public void setLockedUntil(Instant lockedUntil) { this.lockedUntil = lockedUntil; }
  public Instant getCreatedAt() { return createdAt; }
  public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
