package com.slipsaathi.domain;

import jakarta.persistence.*;

@Entity
@Table(name = "daily_metrics")
public class DailyMetric {
  @Id
  @Column(name = "day_key", length = 12)
  private String dayKey;

  @Column(name = "slips_today", nullable = false)
  private int slipsToday = 0;

  @Column(name = "completed_seconds_total", nullable = false)
  private long completedSecondsTotal = 0L;

  @Column(name = "total_retries", nullable = false)
  private int totalRetries = 0;

  @Column(name = "staff_calls", nullable = false)
  private int staffCalls = 0;

  @Column(name = "lang_en", nullable = false)
  private int langEn = 0;

  @Column(name = "lang_hi", nullable = false)
  private int langHi = 0;

  @Column(name = "lang_te", nullable = false)
  private int langTe = 0;

  @Column(name = "lang_ta", nullable = false)
  private int langTa = 0;

  public String getDayKey() { return dayKey; }
  public void setDayKey(String dayKey) { this.dayKey = dayKey; }
  public int getSlipsToday() { return slipsToday; }
  public void setSlipsToday(int slipsToday) { this.slipsToday = slipsToday; }
  public long getCompletedSecondsTotal() { return completedSecondsTotal; }
  public void setCompletedSecondsTotal(long completedSecondsTotal) { this.completedSecondsTotal = completedSecondsTotal; }
  public int getTotalRetries() { return totalRetries; }
  public void setTotalRetries(int totalRetries) { this.totalRetries = totalRetries; }
  public int getStaffCalls() { return staffCalls; }
  public void setStaffCalls(int staffCalls) { this.staffCalls = staffCalls; }
  public int getLangEn() { return langEn; }
  public void setLangEn(int langEn) { this.langEn = langEn; }
  public int getLangHi() { return langHi; }
  public void setLangHi(int langHi) { this.langHi = langHi; }
  public int getLangTe() { return langTe; }
  public void setLangTe(int langTe) { this.langTe = langTe; }
  public int getLangTa() { return langTa; }
  public void setLangTa(int langTa) { this.langTa = langTa; }
}
