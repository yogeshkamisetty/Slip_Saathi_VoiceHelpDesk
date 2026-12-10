package com.slipsaathi.repository;

import com.slipsaathi.domain.LedgerEntry;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface LedgerEntryRepository extends JpaRepository<LedgerEntry, Long> {
  List<LedgerEntry> findTop20ByAccountIdOrderByCreatedAtDesc(Long accountId);
  List<LedgerEntry> findTop50ByOrderByCreatedAtDesc();
}
