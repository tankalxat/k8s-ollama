import http from "k6/http";
import { check, sleep } from "k6";
import { Counter } from "k6/metrics";

const ollamaUrl = __ENV.OLLAMA_URL || "http://localhost:19401";
const model = __ENV.MODEL || "qwen2.5:0.5b";

const requestCount = new Counter("ollama_requests");
const successCount = new Counter("ollama_success");
const errorCount = new Counter("ollama_errors");

const payload = JSON.stringify({
  model: model,
  messages: [
    {
      role: "user",
      content: "Что такое Kubernetes? Ответь одним предложением.",
    },
  ],
  stream: false,
});

const params = {
  headers: { "Content-Type": "application/json" },
  tags: { service: "ollama" },
};

export const options = {
  stages: [
    { duration: "30s", target: 5 },
    { duration: "1m", target: 5 },
    { duration: "30s", target: 10 },
    { duration: "1m", target: 10 },
    { duration: "30s", target: 0 },
  ],
  thresholds: {
    http_req_duration: ["p(95)<5000"],
    http_req_failed: ["rate<0.1"],
  },
};

export default function () {
  requestCount.add(1);

  const res = http.post(`${ollamaUrl}/api/chat`, payload, params);

  const success = check(res, {
    "status is 200": (r) => r.status === 200,
    "has message": (r) => {
      try {
        const body = JSON.parse(r.body);
        return body.message && body.message.content;
      } catch {
        return false;
      }
    },
    "response time < 10s": (r) => r.timings.duration < 10000,
  });

  if (success) {
    successCount.add(1);
  } else {
    errorCount.add(1);
  }

  sleep(1);
}

export function handleSummary(data) {
  return {
    stdout: formatSummary(data),
    "benchmark-results.json": JSON.stringify(data, null, 2),
  };
}

function formatSummary(data) {
  const httpReqs = data.metrics.http_req_duration;
  const ollamaSuccess = data.metrics.ollama_success
    ? data.metrics.ollama_success.values.count
    : 0;
  const ollamaErrors = data.metrics.ollama_errors
    ? data.metrics.ollama_errors.values.count
    : 0;

  return [
    "",
    "=============================",
    "  Ollama Benchmark Results",
    "=============================",
    `  Model:       ${model}`,
    `  URL:         ${ollamaUrl}`,
    "",
    `  Total reqs:  ${data.metrics.http_reqs ? data.metrics.http_reqs.values.count : 0}`,
    `  Success:     ${ollamaSuccess}`,
    `  Errors:      ${ollamaErrors}`,
    "",
    `  p(50): ${httpReqs.values["p(50)"]?.toFixed(0)} ms`,
    `  p(90): ${httpReqs.values["p(90)"]?.toFixed(0)} ms`,
    `  p(95): ${httpReqs.values["p(95)"]?.toFixed(0)} ms`,
    `  p(99): ${httpReqs.values["p(99)"]?.toFixed(0)} ms`,
    `  avg:   ${httpReqs.values["avg"]?.toFixed(0)} ms`,
    `  max:   ${httpReqs.values["max"]?.toFixed(0)} ms`,
    "=============================",
    "",
  ].join("\n");
}
