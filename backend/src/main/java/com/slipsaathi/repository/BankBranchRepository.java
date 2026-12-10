package com.slipsaathi.repository;

import com.slipsaathi.domain.BankBranch;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface BankBranchRepository extends JpaRepository<BankBranch, Long> {
  Optional<BankBranch> findByCode(String code);
  List<BankBranch> findByActiveTrueOrderByCodeAsc();
}
