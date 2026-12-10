package com.slipsaathi.repository;

import com.slipsaathi.domain.DailyMetric;
import org.springframework.data.jpa.repository.JpaRepository;

public interface DailyMetricRepository extends JpaRepository<DailyMetric, String> {}
