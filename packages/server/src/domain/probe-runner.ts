import { randomUUID } from "node:crypto";
import type {
  AssertionResult,
  MonitorDefinition,
  ProbeResult,
  ResponseAssertion
} from "./types.js";

type ProbeResponse = {
  statusCode?: number;
  durationMs: number;
  body?: unknown;
};

type ProbeTransport = (monitor: MonitorDefinition) => Promise<ProbeResponse>;

const getValueAtPath = (payload: unknown, path: string) =>
  path.split(".").reduce<unknown>((current, segment) => {
    if (current && typeof current === "object" && segment in current) {
      return (current as Record<string, unknown>)[segment];
    }
    return undefined;
  }, payload);

const evaluateAssertions = (assertions: ResponseAssertion[] = [], body: unknown) =>
  assertions.map<AssertionResult>((assertion) => {
    const actual = getValueAtPath(body, assertion.path);
    return {
      path: assertion.path,
      expected: assertion.expected,
      actual,
      passed: actual === assertion.expected
    };
  });

export const runProbe = async (
  monitor: MonitorDefinition,
  transport: ProbeTransport
): Promise<ProbeResult> => {
  const startedAt = new Date().toISOString();

  try {
    const response = await transport(monitor);
	    if (monitor.type === "tcp") {
      return {
        id: randomUUID(),
        monitorId: monitor.id,
        startedAt,
        durationMs: response.durationMs,
        status: "success"
      };
	    }

	    const assertionResults = evaluateAssertions(monitor.responseAssertions, response.body);
	    const statusCode = response.statusCode ?? 0;
	    const isExpectedStatus = monitor.expectedStatusCodes.includes(statusCode);
	    const assertionsPassed = assertionResults.every((result) => result.passed);
	    const passed = isExpectedStatus && assertionsPassed;

    return {
      id: randomUUID(),
      monitorId: monitor.id,
      startedAt,
      durationMs: response.durationMs,
	      statusCode,
	      status: passed ? "success" : "failure",
	      errorMessage: passed
	        ? undefined
	        : assertionsPassed
	          ? `Unexpected status code: ${statusCode}`
	          : "Assertion failed",
      assertionResults
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown probe error";
    const isTimeoutError =
      (error instanceof Error && error.name === "AbortError") ||
      /timed out|timeout/i.test(errorMessage);

    return {
      id: randomUUID(),
      monitorId: monitor.id,
      startedAt,
      durationMs: isTimeoutError ? monitor.timeoutMs : 0,
      status: "failure",
      errorMessage
    };
  }
};
