package com.slipsaathi.config;

import com.slipsaathi.domain.*;
import com.slipsaathi.repository.*;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Seeds the 5 role-based bank staff accounts and initial ledger entries only when
 * SEED_DEMO_DATA=true, reading staff passwords exclusively from environment configuration.
 */
@Component
public class DemoDataInitializer implements ApplicationRunner {
  private final StaffUserRepository staffRepo;
  private final BankAccountRepository accountRepo;
  private final LedgerEntryRepository ledgerRepo;
  private final PasswordEncoder passwordEncoder;
  private final boolean seedDemoData;
  private final String adminPassword;
  private final String subMgr1Password;
  private final String subMgr2Password;
  private final String officer1Password;
  private final String officer2Password;

  public DemoDataInitializer(
      StaffUserRepository staffRepo,
      BankAccountRepository accountRepo,
      LedgerEntryRepository ledgerRepo,
      PasswordEncoder passwordEncoder,
      @Value("${app.seed-demo-data:false}") boolean seedDemoData,
      @Value("${app.seed-passwords.admin:}") String adminPassword,
      @Value("${app.seed-passwords.submgr1:}") String subMgr1Password,
      @Value("${app.seed-passwords.submgr2:}") String subMgr2Password,
      @Value("${app.seed-passwords.officer1:}") String officer1Password,
      @Value("${app.seed-passwords.officer2:}") String officer2Password) {
    this.staffRepo = staffRepo;
    this.accountRepo = accountRepo;
    this.ledgerRepo = ledgerRepo;
    this.passwordEncoder = passwordEncoder;
    this.seedDemoData = seedDemoData;
    this.adminPassword = adminPassword;
    this.subMgr1Password = subMgr1Password;
    this.subMgr2Password = subMgr2Password;
    this.officer1Password = officer1Password;
    this.officer2Password = officer2Password;
  }

  @Override
  @Transactional
  public void run(ApplicationArguments args) {
    if (!seedDemoData) {
      return;
    }

    if (staffRepo.count() == 0) {
      Instant now = Instant.now();
      List<StaffUser> staff = List.of(
          createStaff("manager.admin", requirePassword(adminPassword, "SEED_ADMIN_PASSWORD"),
              "Rajeshwar Rao (Main Bank Manager)", StaffRole.ADMIN, "ALL", now),
          createStaff("submgr.office1", requirePassword(subMgr1Password, "SEED_SUBMGR1_PASSWORD"),
              "Lakshmi Narayana (Sub-Manager — Rampur)", StaffRole.SUB_MANAGER, "OFFICE_1", now),
          createStaff("submgr.office2", requirePassword(subMgr2Password, "SEED_SUBMGR2_PASSWORD"),
              "Anitha Devi (Sub-Manager — Tenali)", StaffRole.SUB_MANAGER, "OFFICE_2", now),
          createStaff("officer.counter1", requirePassword(officer1Password, "SEED_OFFICER1_PASSWORD"),
              "Suresh Babu (Bank Officer — Rampur)", StaffRole.OFFICER, "OFFICE_1", now),
          createStaff("officer.counter2", requirePassword(officer2Password, "SEED_OFFICER2_PASSWORD"),
              "Padma Priya (Bank Officer — Tenali)", StaffRole.OFFICER, "OFFICE_2", now)
      );
      staffRepo.saveAll(staff);
    }

    if (ledgerRepo.count() == 0) {
      Instant now = Instant.now();
      for (BankAccount acc : accountRepo.findAll()) {
        if (acc.getBalance().compareTo(BigDecimal.ZERO) > 0) {
          LedgerEntry entry = new LedgerEntry();
          entry.setAccountId(acc.getId());
          entry.setEntryType("CREDIT");
          entry.setAmount(acc.getBalance());
          entry.setBalanceBefore(BigDecimal.ZERO);
          entry.setBalanceAfter(acc.getBalance());
          entry.setDescription("Opening demo balance");
          entry.setPerformedBy("SYSTEM_SEED");
          entry.setCreatedAt(now);
          ledgerRepo.save(entry);
        }
      }
    }
  }

  private static String requirePassword(String value, String envName) {
    if (value == null || value.isBlank()) {
      throw new IllegalStateException(
          "SEED_DEMO_DATA=true requires " + envName + " to be configured.");
    }
    return value;
  }

  private StaffUser createStaff(
      String username,
      String rawPassword,
      String fullName,
      StaffRole role,
      String zoneCode,
      Instant now) {
    StaffUser user = new StaffUser();
    user.setUsername(username);
    user.setPasswordHash(passwordEncoder.encode(rawPassword));
    user.setFullName(fullName);
    user.setRole(role);
    user.setZoneCode(zoneCode);
    user.setActive(true);
    user.setFailedAttempts(0);
    user.setCreatedAt(now);
    return user;
  }
}
