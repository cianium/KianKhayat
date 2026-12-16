# Build separately from the Studio runtime. Pin NODE_IMAGE to a reviewed digest during provisioning.
ARG NODE_IMAGE=node:24-bookworm
FROM ${NODE_IMAGE}
RUN apt-get update && apt-get install -y --no-install-recommends clamav git ca-certificates && rm -rf /var/lib/apt/lists/*
# Supply a current read-only ClamAV database at runtime. Never pass deployment credentials.
WORKDIR /source
