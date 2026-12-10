package com.slipsaathi.repository;

import com.slipsaathi.domain.TransactionTicket;
import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface TransactionTicketRepository extends JpaRepository<TransactionTicket, String> {
  Optional<TransactionTicket> findByIdempotencyKey(String idempotencyKey);

  @Query("SELECT COUNT(t) FROM TransactionTicket t WHERE t.tokenDay = :day")
  long countByTokenDay(@Param("day") String day);

  @Query("SELECT t FROM TransactionTicket t WHERE t.expiresAt > :now ORDER BY " +
         "CASE t.priority WHEN 'HIGH' THEN 1 WHEN 'MEDIUM' THEN 2 ELSE 3 END, t.createdAt DESC")
  List<TransactionTicket> findActiveOrdered(@Param("now") Instant now);

  @Query("SELECT t FROM TransactionTicket t WHERE t.expiresAt > :now AND t.branchCode = :branchCode ORDER BY " +
         "CASE t.priority WHEN 'HIGH' THEN 1 WHEN 'MEDIUM' THEN 2 ELSE 3 END, t.createdAt DESC")
  List<TransactionTicket> findActiveByBranchOrdered(
      @Param("now") Instant now,
      @Param("branchCode") String branchCode);

  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("SELECT t FROM TransactionTicket t WHERE t.id = :id")
  Optional<TransactionTicket> findByIdForUpdate(@Param("id") String id);
}
