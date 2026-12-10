package com.slipsaathi.config;

import com.slipsaathi.security.JwtAuthFilter;
import com.slipsaathi.security.RateLimitFilter;
import jakarta.servlet.http.HttpServletResponse;
import java.util.Arrays;
import java.util.List;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

@Configuration
@EnableWebSecurity
@EnableMethodSecurity
public class SecurityConfig {

  @Bean
  public PasswordEncoder passwordEncoder() {
    return new BCryptPasswordEncoder(12);
  }

  @Bean
  public org.springframework.security.core.userdetails.UserDetailsService userDetailsService() {
    return username -> {
      throw new org.springframework.security.core.userdetails.UsernameNotFoundException(username);
    };
  }

  @Bean
  public SecurityFilterChain securityFilterChain(
      HttpSecurity http,
      JwtAuthFilter jwtAuthFilter,
      RateLimitFilter rateLimitFilter,
      AppProperties properties) throws Exception {

    http
        .csrf(AbstractHttpConfigurer::disable)
        .cors(cors -> cors.configurationSource(corsConfigurationSource(properties)))
        .sessionManagement(sm -> sm.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .headers(headers -> headers
            .frameOptions(frame -> frame.deny())
            .referrerPolicy(ref -> ref.policy(ReferrerPolicyHeaderWriter.ReferrerPolicy.NO_REFERRER))
            .contentSecurityPolicy(csp -> csp.policyDirectives(
                "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
                "font-src 'self' https://fonts.gstatic.com data:; img-src 'self' blob: data:; " +
                "media-src 'self' blob: data:; connect-src 'self'; object-src 'none'"))
        )
        .exceptionHandling(ex -> ex
            .authenticationEntryPoint((req, res, authException) -> {
              if (req.getRequestURI().startsWith("/api/")) {
                res.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
                res.setContentType(MediaType.APPLICATION_JSON_VALUE);
                res.getWriter().write("{\"error\":\"UNAUTHORIZED\",\"message\":\"Login required.\"}");
              } else {
                res.sendRedirect("/admin");
              }
            })
            .accessDeniedHandler((req, res, accessDeniedException) -> {
              res.setStatus(HttpServletResponse.SC_FORBIDDEN);
              res.setContentType(MediaType.APPLICATION_JSON_VALUE);
              res.getWriter().write("{\"error\":\"FORBIDDEN\",\"message\":\"Insufficient permissions for this action.\"}");
            })
        )
        .authorizeHttpRequests(auth -> auth
            // Public health, auth, kiosk lookup, onboarding, OTP, media & tickets creation
            .requestMatchers("/api/health", "/api/auth/**", "/api/banks/**").permitAll()
            .requestMatchers("/api/kiosk/**", "/api/otp/**", "/api/onboarding/**").permitAll()
            .requestMatchers("/api/demo/**").permitAll()
            .requestMatchers(HttpMethod.POST, "/api/tickets", "/api/metrics", "/api/passbook", "/api/speak").permitAll()
            // Role-protected Admin & Staff APIs
            .requestMatchers("/api/admin/**").hasRole("ADMIN")
            .requestMatchers("/api/staff/**", "/api/tickets", "/api/tickets/**", "/api/metrics")
                .hasAnyRole("ADMIN", "SUB_MANAGER", "OFFICER")
            .requestMatchers("/api/**").authenticated()
            // Frontend SPA routes & static assets
            .anyRequest().permitAll()
        )
        .addFilterBefore(rateLimitFilter, UsernamePasswordAuthenticationFilter.class)
        .addFilterBefore(jwtAuthFilter, UsernamePasswordAuthenticationFilter.class);

    return http.build();
  }

  @Bean
  public CorsConfigurationSource corsConfigurationSource(AppProperties properties) {
    CorsConfiguration config = new CorsConfiguration();
    String rawOrigins = properties.security().corsOrigins();
    if (rawOrigins != null && !rawOrigins.isBlank()) {
      List<String> origins = Arrays.stream(rawOrigins.split(","))
          .map(String::trim)
          .filter(s -> !s.isEmpty())
          .toList();
      config.setAllowedOrigins(origins);
      config.setAllowCredentials(true);
    } else {
      config.setAllowedOriginPatterns(List.of("http://localhost:*", "http://127.0.0.1:*"));
      config.setAllowCredentials(true);
    }
    config.setAllowedMethods(List.of("GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"));
    config.setAllowedHeaders(List.of("Content-Type", "Authorization", "Idempotency-Key"));

    UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
    source.registerCorsConfiguration("/api/**", config);
    return source;
  }
}
