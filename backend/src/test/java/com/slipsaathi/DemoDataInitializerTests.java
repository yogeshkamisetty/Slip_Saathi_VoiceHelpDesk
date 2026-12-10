package com.slipsaathi;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.slipsaathi.config.DemoDataInitializer;
import com.slipsaathi.domain.StaffUser;
import com.slipsaathi.repository.BankAccountRepository;
import com.slipsaathi.repository.LedgerEntryRepository;
import com.slipsaathi.repository.StaffUserRepository;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.boot.test.context.ConfigDataApplicationContextInitializer;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

class DemoDataInitializerTests {

  private ApplicationContextRunner newRunner(
      StaffUserRepository staffRepo,
      BankAccountRepository accountRepo,
      LedgerEntryRepository ledgerRepo,
      PasswordEncoder encoder) {
    return new ApplicationContextRunner()
        .withInitializer(new ConfigDataApplicationContextInitializer())
        .withBean(StaffUserRepository.class, () -> staffRepo)
        .withBean(BankAccountRepository.class, () -> accountRepo)
        .withBean(LedgerEntryRepository.class, () -> ledgerRepo)
        .withBean(PasswordEncoder.class, () -> encoder)
        .withUserConfiguration(DemoDataInitializer.class);
  }

  @Test
  void skipsDemoSeedingWhenSeedDemoDataIsFalse() {
    StaffUserRepository staffRepo = mock(StaffUserRepository.class);
    BankAccountRepository accountRepo = mock(BankAccountRepository.class);
    LedgerEntryRepository ledgerRepo = mock(LedgerEntryRepository.class);
    when(staffRepo.count()).thenReturn(0L);
    when(ledgerRepo.count()).thenReturn(0L);

    newRunner(staffRepo, accountRepo, ledgerRepo, new BCryptPasswordEncoder(4)).run(ctx -> {
      assertThat(ctx).hasNotFailed();
      ctx.getBean(DemoDataInitializer.class).run(new DefaultApplicationArguments());
      verify(staffRepo, never()).saveAll(anyList());
    });
  }

  @Test
  void failsWhenSeedDemoDataEnabledWithoutPasswords() {
    StaffUserRepository staffRepo = mock(StaffUserRepository.class);
    BankAccountRepository accountRepo = mock(BankAccountRepository.class);
    LedgerEntryRepository ledgerRepo = mock(LedgerEntryRepository.class);
    when(staffRepo.count()).thenReturn(0L);

    newRunner(staffRepo, accountRepo, ledgerRepo, new BCryptPasswordEncoder(4))
        .withPropertyValues("app.seed-demo-data=true")
        .run(ctx -> {
          DemoDataInitializer initializer = ctx.getBean(DemoDataInitializer.class);
          assertThatThrownBy(() -> initializer.run(new DefaultApplicationArguments()))
              .isInstanceOf(IllegalStateException.class);
          verify(staffRepo, never()).saveAll(anyList());
        });
  }

  @Test
  @SuppressWarnings("unchecked")
  void seedsDemoStaffUsingConfiguredPasswordsWhenEnabled() {
    StaffUserRepository staffRepo = mock(StaffUserRepository.class);
    BankAccountRepository accountRepo = mock(BankAccountRepository.class);
    LedgerEntryRepository ledgerRepo = mock(LedgerEntryRepository.class);
    PasswordEncoder encoder = new BCryptPasswordEncoder(4);
    when(staffRepo.count()).thenReturn(0L);
    when(ledgerRepo.count()).thenReturn(1L);

    newRunner(staffRepo, accountRepo, ledgerRepo, encoder)
        .withPropertyValues(
            "app.seed-demo-data=true",
            "app.seed-passwords.admin=TestAdminPass!1",
            "app.seed-passwords.submgr1=TestSub1Pass!1",
            "app.seed-passwords.submgr2=TestSub2Pass!1",
            "app.seed-passwords.officer1=TestOff1Pass!1",
            "app.seed-passwords.officer2=TestOff2Pass!1")
        .run(ctx -> {
          ctx.getBean(DemoDataInitializer.class).run(new DefaultApplicationArguments());
          ArgumentCaptor<List<StaffUser>> captor = ArgumentCaptor.forClass(List.class);
          verify(staffRepo).saveAll(captor.capture());
          List<StaffUser> saved = captor.getValue();
          assertThat(saved).hasSize(5);
          StaffUser admin = saved.stream()
              .filter(u -> "manager.admin".equals(u.getUsername()))
              .findFirst()
              .orElseThrow();
          assertThat(encoder.matches("TestAdminPass!1", admin.getPasswordHash())).isTrue();
        });
  }
}
