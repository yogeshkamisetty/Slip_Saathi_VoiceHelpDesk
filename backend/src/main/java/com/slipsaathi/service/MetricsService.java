package com.slipsaathi.service;

import com.slipsaathi.domain.DailyMetric;
import com.slipsaathi.dto.KioskDtos.MetricsEventRequest;
import com.slipsaathi.dto.KioskDtos.MetricsSummaryResponse;
import com.slipsaathi.repository.DailyMetricRepository;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Map;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class MetricsService {
  private final DailyMetricRepository metricRepo;

  public MetricsService(DailyMetricRepository metricRepo) {
    this.metricRepo = metricRepo;
  }

  private String todayKey() {
    return LocalDate.now(ZoneId.of("Asia/Kolkata")).toString();
  }

  @Transactional
  public void recordMetric(MetricsEventRequest input) {
    String key = todayKey();
    DailyMetric m = metricRepo.findById(key).orElseGet(() -> {
      DailyMetric fresh = new DailyMetric();
      fresh.setDayKey(key);
      return fresh;
    });

    if ("completed".equals(input.event())) {
      m.setSlipsToday(m.getSlipsToday() + 1);
      m.setCompletedSecondsTotal(m.getCompletedSecondsTotal() + Math.round(input.seconds()));
    } else if ("staff_called".equals(input.event())) {
      m.setStaffCalls(m.getStaffCalls() + 1);
    }
    m.setTotalRetries(m.getTotalRetries() + input.retries());

    switch (input.lang()) {
      case "en" -> m.setLangEn(m.getLangEn() + 1);
      case "hi" -> m.setLangHi(m.getLangHi() + 1);
      case "te" -> m.setLangTe(m.getLangTe() + 1);
      case "ta" -> m.setLangTa(m.getLangTa() + 1);
    }
    metricRepo.save(m);
  }

  @Transactional(readOnly = true)
  public MetricsSummaryResponse getSummary() {
    DailyMetric m = metricRepo.findById(todayKey()).orElseGet(DailyMetric::new);
    int avgSeconds = m.getSlipsToday() > 0
        ? (int) Math.round((double) m.getCompletedSecondsTotal() / m.getSlipsToday())
        : 0;
    return new MetricsSummaryResponse(
        m.getSlipsToday(),
        avgSeconds,
        m.getTotalRetries(),
        m.getStaffCalls(),
        Map.of(
            "en", m.getLangEn(),
            "hi", m.getLangHi(),
            "te", m.getLangTe(),
            "ta", m.getLangTa()));
  }
}
