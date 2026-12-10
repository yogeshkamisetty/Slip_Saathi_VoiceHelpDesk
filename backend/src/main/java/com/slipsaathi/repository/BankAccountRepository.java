package com.slipsaathi.repository;

import com.slipsaathi.domain.BankAccount;
import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface BankAccountRepository extends JpaRepository<BankAccount, Long> {
  Optional<BankAccount> findByAccountNumber(String accountNumber);
  Optional<BankAccount> findByMobileNumber(String mobileNumber);
  boolean existsByAccountNumber(String accountNumber);
  boolean existsByMobileNumber(String mobileNumber);
  List<BankAccount> findByStatusOrderByCreatedAtDesc(String status);
  List<BankAccount> findByStatusAndBankCodeOrderByCreatedAtDesc(String status, String bankCode);
  List<BankAccount> findAllByOrderByIdAsc();

  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("SELECT a FROM BankAccount a WHERE a.id = :id")
  Optional<BankAccount> findByIdForUpdate(@Param("id") Long id);
}
