package com.slipsaathi.config;

import com.slipsaathi.domain.*;
import com.slipsaathi.repository.*;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Seeds the 5 role-based bank staff accounts (1 Admin Manager, 2 Sub-Managers, 2 Officers)
 * and initial ledger entries idempotently using the live BCrypt PasswordEncoder.
 */
@Component
public class DemoDataInitializer implements ApplicationRunner {
  private final StaffUserRepository staffRepo;
  private final BankAccountRepository accountRepo;
  private final LedgerEntryRepository ledgerRepo;
  private final PasswordEncoder passwordEncoder;

  public DemoDataInitializer(
      StaffUserRepository staffRepo,
      BankAccountRepository accountRepo,
      LedgerEntryRepository ledgerRepo,
      PasswordEncoder passwordEncoder) {
    this.staffRepo = staffRepo;
    this.accountRepo = accountRepo;
    this.ledgerRepo = ledgerRepo;
    this.passwordEncoder = passwordEncoder;
  }

  @Override
  @Transactional
  public void run(ApplicationArguments args) {
    if (staffRepo.count() == 0) {
      Instant now = Instant.now();
      List<StaffUser> staff = List.of(
          createStaff("manager.admin", "Manager@123", "Rajeshwar Rao (Main Bank Manager)", StaffRole.ADMIN, "ALL", now),
          createStaff("submgr.office1", "SubMgr1@123", "Lakshmi Narayana (Sub-Manager — Rampur)", StaffRole.SUB_MANAGER, "OFFICE_1", now),
          createStaff("submgr.office2", "SubMgr2@123", "Anitha Devi (Sub-Manager — Tenali)", StaffRole.SUB_MANAGER, "OFFICE_2", now),
          createStaff("officer.counter1", "Officer1@123", "Suresh Babu (Bank Officer — Rampur)", StaffRole.OFFICER, "OFFICE_1", now),
          createStaff("officer.counter2", "Officer2@123", "Padma Priya (Bank Officer — Tenali)", StaffRole.OFFICER, "OFFICE_2", now)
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
