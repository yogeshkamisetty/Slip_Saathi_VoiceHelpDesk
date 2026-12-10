package com.slipsaathi;

import static org.assertj.core.api.Assertions.assertThat;

import com.slipsaathi.config.AppProperties;
import com.slipsaathi.security.JwtService;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.context.ConfigDataApplicationContextInitializer;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.Configuration;

class JwtConfigStartupTests {

  @Configuration
  @EnableConfigurationProperties(AppProperties.class)
  static class TestPropsConfig {}

  private final ApplicationContextRunner contextRunner = new ApplicationContextRunner()
      .withInitializer(new ConfigDataApplicationContextInitializer())
      .withUserConfiguration(TestPropsConfig.class, JwtService.class);

  @Test
  void refusesToStartWithoutJwtSecretOutsideH2AndTestProfiles() {
    contextRunner.run(context -> {
      assertThat(context).hasFailed();
      assertThat(context.getStartupFailure())
          .hasRootCauseInstanceOf(IllegalStateException.class);
    });
  }

  @Test
  void startsWithDevJwtSecretInH2Profile() {
    contextRunner
        .withPropertyValues("spring.profiles.active=h2")
        .run(context -> assertThat(context).hasNotFailed());
  }
}
