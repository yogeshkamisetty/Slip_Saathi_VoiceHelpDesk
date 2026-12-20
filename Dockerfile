# Stage 1: Build React + Vite frontend (preserving public/audio, seed/, .figma/)
FROM node:24-alpine AS frontend
WORKDIR /app
COPY package.json ./
RUN npm install --no-audit --no-fund
COPY index.html tsconfig.json vite.config.ts ./
COPY .figma ./.figma
COPY seed ./seed
COPY public ./public
COPY shared ./shared
COPY src ./src
RUN npm run build

# Stage 2: Build Java 21 Spring Boot JAR with Maven + embedded static UI
FROM maven:3.9-eclipse-temurin-21-alpine AS backend
WORKDIR /workspace
COPY backend/pom.xml ./pom.xml
RUN mvn dependency:go-offline -B
COPY backend/src ./src
COPY --from=frontend /app/dist ./src/main/resources/static
RUN mvn package -DskipTests -B

# Stage 3: Minimal hardened Java 21 JRE Alpine runtime
FROM eclipse-temurin:21-jre-alpine
WORKDIR /app
RUN addgroup -S slipsaathi && adduser -S slipsaathi -G slipsaathi
COPY --from=backend /workspace/target/*.jar /app/app.jar
USER slipsaathi
ENV PORT=8081
EXPOSE 8081
HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD wget -q --spider http://127.0.0.1:8081/api/health || exit 1
# Full path: Zoho AppSail starts the container without the image's PATH
ENTRYPOINT ["/opt/java/openjdk/bin/java", "-jar", "/app/app.jar"]
