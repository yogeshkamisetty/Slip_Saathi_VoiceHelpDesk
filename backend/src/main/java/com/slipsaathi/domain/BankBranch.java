package com.slipsaathi.domain;

import jakarta.persistence.*;

@Entity
@Table(name = "banks")
public class BankBranch {
  @Id
  @GeneratedValue(strategy = GenerationType.IDENTITY)
  private Long id;

  @Column(nullable = false, unique = true, length = 32)
  private String code;

  @Column(nullable = false, length = 120)
  private String name;

  @Column(name = "branch_name", nullable = false, length = 120)
  private String branchName;

  @Column(nullable = false, length = 80)
  private String city;

  @Column(name = "ifsc_prefix", nullable = false, length = 16)
  private String ifscPrefix;

  @Column(name = "zone_code", nullable = false, length = 16)
  private String zoneCode;

  @Column(name = "account_length", nullable = false)
  private int accountLength = 12;

  @Column(nullable = false)
  private boolean active = true;

  public Long getId() { return id; }
  public String getCode() { return code; }
  public void setCode(String code) { this.code = code; }
  public String getName() { return name; }
  public void setName(String name) { this.name = name; }
  public String getBranchName() { return branchName; }
  public void setBranchName(String branchName) { this.branchName = branchName; }
  public String getCity() { return city; }
  public void setCity(String city) { this.city = city; }
  public String getIfscPrefix() { return ifscPrefix; }
  public void setIfscPrefix(String ifscPrefix) { this.ifscPrefix = ifscPrefix; }
  public String getZoneCode() { return zoneCode; }
  public void setZoneCode(String zoneCode) { this.zoneCode = zoneCode; }
  public int getAccountLength() { return accountLength; }
  public void setAccountLength(int accountLength) { this.accountLength = accountLength; }
  public boolean isActive() { return active; }
  public void setActive(boolean active) { this.active = active; }
}
