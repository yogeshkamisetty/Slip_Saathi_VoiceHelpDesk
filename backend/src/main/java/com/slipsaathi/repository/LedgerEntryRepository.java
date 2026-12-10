package com.slipsaathi.repository;

import com.slipsaathi.domain.LedgerEntry;
import java.util.List;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface LedgerEntryRepository extends JpaRepository<LedgerEntry, Long> {
  List<LedgerEntry> findTop20ByAccountIdOrderByCreatedAtDesc(Long accountId);
  List<LedgerEntry> findTop50ByOrderByCreatedAtDesc();

  @Query("""
      SELECT l FROM LedgerEntry l
      JOIN BankAccount a ON a.id = l.accountId
      JOIN BankBranch b ON b.code = a.bankCode
      WHERE b.zoneCode = :zoneCode
      ORDER BY l.createdAt DESC
      """)
  List<LedgerEntry> findRecentByZoneCode(@Param("zoneCode") String zoneCode, Pageable pageable);
}
