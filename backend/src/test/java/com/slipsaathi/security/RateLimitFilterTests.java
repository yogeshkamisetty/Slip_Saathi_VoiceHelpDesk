package com.slipsaathi.security;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

class RateLimitFilterTests {

  @Test
  void changingXForwardedForDoesNotResetRateLimit() throws Exception {
    RateLimitFilter filter = new RateLimitFilter();

    for (int i = 1; i <= 15; i++) {
      MockHttpServletRequest req = new MockHttpServletRequest("POST", "/api/auth/login");
      req.setRemoteAddr("203.0.113.10");
      req.addHeader("X-Forwarded-For", "198.51.100." + i);
      MockHttpServletResponse res = new MockHttpServletResponse();
      filter.doFilter(req, res, new MockFilterChain());
      assertThat(res.getStatus()).isEqualTo(200);
    }

    MockHttpServletRequest sixteenth = new MockHttpServletRequest("POST", "/api/auth/login");
    sixteenth.setRemoteAddr("203.0.113.10");
    sixteenth.addHeader("X-Forwarded-For", "198.51.100.99");
    MockHttpServletResponse sixteenthRes = new MockHttpServletResponse();
    filter.doFilter(sixteenth, sixteenthRes, new MockFilterChain());

    assertThat(sixteenthRes.getStatus()).isEqualTo(429);
  }
}
