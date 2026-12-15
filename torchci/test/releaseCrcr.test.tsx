import type {
  CrcrRepo,
  ReleaseCrcr,
  ReleaseIndex,
} from "lib/api/releases/types";
import type { ReleaseResource } from "lib/releasePortal/api";
import { ReleaseCrcrPageContent } from "pages/release/[version]/crcr";
import { renderToStaticMarkup } from "react-dom/server";

const retry = async () => {};

function resource<Answer>(
  data: Answer | undefined,
  error: unknown = undefined
): ReleaseResource<Answer> {
  return {
    data,
    error,
    isLoading: data === undefined && error === undefined,
    retry,
  };
}

const index: ReleaseIndex = {
  active: [],
  releases: [
    {
      version: "2.16.0",
      type: "minor",
      branch: "release/2.16",
      ga_date: "2026-12-17",
      ga_planned: true,
      progress: { done: 3, total: 5 },
      phase: "RC build",
      status: "in_progress",
    },
  ],
  pagination: { next: null, previous: null },
};

const failed: CrcrRepo = {
  repo: "vllm-project/vllm",
  level: "L2",
  rc: "rc9",
  result: "failed",
  summary: "3 of 212 jobs failed",
  failing_jobs: [
    {
      name: "Compile Unit Tests",
      url: "https://github.com/vllm-project/vllm/actions/runs/1/job/2",
    },
    { name: "Distributed Tests", url: null },
  ],
  owner: "vLLM CI oncall",
  run_url: "https://github.com/vllm-project/vllm/actions/runs/1",
  finished_at: "2026-10-29T10:12:00Z",
  hud_url: null,
};

const silent: CrcrRepo = {
  repo: "Ascend/pytorch",
  level: "L3",
  rc: "rc9",
  result: "no_result",
  summary: "No result reported for rc9",
  failing_jobs: [],
  owner: "Ascend CI oncall",
  run_url: null,
  finished_at: null,
  hud_url: null,
};

const passed: CrcrRepo = {
  repo: "sgl-project/sglang",
  level: "L2",
  rc: "rc9",
  result: "passed",
  summary: "48 of 48 jobs passed",
  failing_jobs: [],
  owner: "SGLang CI oncall",
  run_url: "https://github.com/sgl-project/sglang/actions/runs/7",
  finished_at: "2026-10-29T08:12:00Z",
  hud_url: null,
};

const crcr: ReleaseCrcr = {
  rc: "rc9",
  summary: { repos: 3, passing: 1, failing: 1, no_result: 1 },
  repos: [failed, silent, passed],
};

// Every repo reported: what the mockup draws.
const reported: ReleaseCrcr = {
  rc: "rc9",
  summary: { repos: 2, passing: 1, failing: 1, no_result: 0 },
  repos: [failed, passed],
};

// A failed repo with this many failing jobs, named "Job 1" to "Job <count>".
function failedWithJobs(count: number): ReleaseCrcr {
  const jobs = Array.from({ length: count }, (_, i) => ({
    name: `Job ${i + 1}`,
    url: `https://github.com/vllm-project/vllm/actions/runs/1/job/${i + 1}`,
  }));
  return {
    rc: "rc9",
    summary: { repos: 1, passing: 0, failing: 1, no_result: 0 },
    repos: [{ ...failed, failing_jobs: jobs }],
  };
}

function render(
  data: ReleaseCrcr | undefined,
  error: unknown = undefined,
  version = "2.16.0"
) {
  return renderToStaticMarkup(
    <ReleaseCrcrPageContent
      version={version}
      crcr={resource(data, error)}
      index={resource(index)}
    />
  );
}

// The text of a table's header cells, in order.
function headers(html: string): string[] {
  // `<th` must not match `<thead`, and emotion puts a style element before a cell.
  return [...html.matchAll(/<th(?: [^>]*)?>(.*?)<\/th>/g)].map((m) =>
    m[1].replace(/<style[^>]*>.*?<\/style>/g, "")
  );
}

describe("release downstream validation page", () => {
  test("has the mockup's title, links, description and note", () => {
    const html = render(reported);
    expect(html).toContain("Downstream validation");
    expect(html).toContain(": PyTorch 2.16.0 rc9");
    expect(html).toContain('href="/release/2.16.0"');
    expect(html).toContain("← Back to PyTorch 2.16.0");
    expect(html).toContain('href="/crcr"');
    expect(html).toContain("CRCR dashboard");
    expect(html).toContain("Allowlist");
    expect(html).toContain(
      'href="https://github.com/pytorch/pytorch/blob/main/.github/allowlist.yml"'
    );
    expect(html).toContain(
      "CI results from every downstream repo that has opted in to release runs (L2 and above, with release in its allowlist events), for the current RC. A repo that has not reported yet is listed as No result. Problems sort first."
    );
    expect(html).toContain("<strong>Informational.</strong>");
    expect(html).toContain(
      "A downstream failure does not block the release. Each downstream repo owns its failures; the release manager makes the go/no-go call."
    );
    // The note has no icon, as drawn. (The class is in the stylesheet text anyway.)
    expect(html).not.toContain('class="MuiAlert-icon');
  });

  test("has three stat cards, with a red outline on failing", () => {
    const html = render(reported);
    for (const text of [
      "Downstream repos",
      "L2 and above",
      "Passing",
      "rc9",
      "Failing",
      "needs a look",
    ]) {
      expect(html).toContain(`>${text}<`);
    }
    expect(html.match(/data-testid="crcr-stat/g)).toHaveLength(3);
    expect(html.match(/data-testid="crcr-stat-alert"/g)).toHaveLength(1);
    // no fourth card when every repo reported, but the description still says every
    // opted-in repo is listed
    expect(html).not.toContain(">reported nothing<");
    expect(html).not.toContain("shown once their run");
  });

  test("has a fourth card, and says so, when a repo reported nothing", () => {
    const html = render(crcr);
    expect(html.match(/data-testid="crcr-stat/g)).toHaveLength(4);
    expect(html).toContain(">reported nothing<");
  });

  test("no failing repo, no red outline", () => {
    const html = render({
      ...reported,
      summary: { repos: 1, passing: 1, failing: 0, no_result: 0 },
      repos: [passed],
    });
    expect(html).not.toContain("crcr-stat-alert");
    expect(html).toContain(">no failures<");
  });

  test("has the mockup's columns", () => {
    expect(headers(render(reported))).toEqual([
      "Repo",
      "Level",
      "RC",
      "Result",
      "Summary",
      "Evidence",
      "Last run",
    ]);
  });

  test("lists the repos in the order the API gave them", () => {
    const html = render(crcr);
    // A repo of the API's order is not re-sorted by the page.
    expect(html.indexOf("vllm-project/vllm")).toBeLessThan(
      html.indexOf("Ascend/pytorch")
    );
    expect(html.indexOf("Ascend/pytorch")).toBeLessThan(
      html.indexOf("sgl-project/sglang")
    );
  });

  test("a failed repo: its result, jobs, owner, run and time", () => {
    const html = render(reported);
    expect(html).toMatch(/aria-hidden="true">✕ <\/span>Failed/);
    expect(html).toContain("3 of 212 jobs failed");
    expect(html).toContain("failing jobs:");
    expect(html).toContain(
      'href="https://github.com/vllm-project/vllm/actions/runs/1/job/2"'
    );
    expect(html).toContain("Compile Unit Tests");
    // a job the downstream reported without a log link is text, not a dead link
    expect(html).toContain("Distributed Tests");
    expect(html).not.toMatch(/<a[^>]*>Distributed Tests/);
    expect(html).toContain("· owner: vLLM CI oncall");
    expect(html).toContain(
      'href="https://github.com/vllm-project/vllm/actions/runs/1"'
    );
    expect(html).toContain("CRCR run");
    expect(html).toContain('dateTime="2026-10-29T10:12:00Z"');
    expect(html).toContain(">Oct 29, 2026, 10:12 AM UTC<");
  });

  test("names the first three failing jobs and folds the rest behind +N more", () => {
    const html = render(failedWithJobs(5));
    for (const name of ["Job 1", "Job 2", "Job 3"]) {
      expect(html).toContain(name);
    }
    expect(html).not.toContain("Job 4");
    expect(html).not.toContain("Job 5");
    expect(html).toContain("+2 more");
    expect(html).toContain('aria-expanded="false"');
  });

  test("one job over the limit folds as +1 more", () => {
    const html = render(failedWithJobs(4));
    expect(html).not.toContain("Job 4");
    expect(html).toContain("+1 more");
  });

  test("three failing jobs or fewer have nothing to expand", () => {
    for (const count of [1, 2, 3]) {
      const html = render(failedWithJobs(count));
      expect(html).toContain(`Job ${count}`);
      expect(html).not.toContain(" more");
      expect(html).not.toContain("aria-expanded");
    }
  });

  test("a passed repo: its result, summary and time, and no jobs or owner line", () => {
    const html = render({
      ...reported,
      summary: { repos: 1, passing: 1, failing: 0, no_result: 0 },
      repos: [passed],
    });
    expect(html).toMatch(/aria-hidden="true">● <\/span>Passed/);
    expect(html).toContain("48 of 48 jobs passed");
    expect(html).toContain(">Oct 29, 2026, 8:12 AM UTC<");
    expect(html).not.toContain("failing jobs:");
    expect(html).not.toContain("owner:");
  });

  test("the level is a pill and the RC plain text", () => {
    const html = render(reported);
    expect(html).toMatch(/<span class="MuiChip-label[^"]*">L2<\/span>/);
    expect(html).toMatch(/<td[^>]*>rc9<\/td>/);
  });

  test("a repo links to its CRCR HUD page for this release, and to its own run", () => {
    const html = render(reported);
    expect(html).toContain(
      'href="/crcr/vllm-project/vllm?event=release&amp;version=2.16.0"'
    );
    expect(html).toContain(
      'href="/crcr/sgl-project/sglang?event=release&amp;version=2.16.0"'
    );
    // Not the repo page's default view, which has no release in it.
    expect(html).not.toContain('href="/crcr/vllm-project/vllm"');
  });

  test("uses the API's HUD link for a repo when it has one", () => {
    const html = render({
      ...reported,
      repos: [
        {
          ...passed,
          hud_url:
            "https://hud.pytorch.org/crcr/sgl-project/sglang?event=release&version=2.16.0",
        },
      ],
    });
    expect(html).toContain(
      'href="https://hud.pytorch.org/crcr/sgl-project/sglang?event=release&amp;version=2.16.0"'
    );
    expect(html).not.toContain('href="/crcr/sgl-project/sglang');
  });

  test("an opted-in repo with nothing reported shows as no result", () => {
    const html = render(crcr);
    expect(html).toMatch(/aria-hidden="true">○ <\/span>No result/);
    expect(html).toContain("No result reported for rc9");
    expect(html).toContain("owner: Ascend CI oncall");
    expect(html).not.toContain("· owner: Ascend CI oncall");
    // it has no run and no time to show
    expect(html).not.toContain("Run unavailable");
    expect(html).not.toContain("Not reported");
  });

  test("a passed or failed run without a link says so", () => {
    const html = render({
      ...crcr,
      summary: { repos: 1, passing: 1, failing: 0, no_result: 0 },
      repos: [{ ...passed, run_url: null, finished_at: null }],
    });
    expect(html).toContain("Run unavailable");
    expect(html).toContain("Not reported");
  });

  test("a time that is not a date says not reported", () => {
    const html = render({
      ...crcr,
      repos: [{ ...passed, finished_at: "yesterday-ish" }],
    });
    expect(html).toContain(">Not reported<");
  });

  test("a failed repo with no job details or owner says so", () => {
    const html = render({
      ...reported,
      repos: [{ ...failed, failing_jobs: [], owner: null }],
    });
    expect(html).toContain("job details not reported");
    expect(html).not.toContain("owner:");
  });

  test("a release with no release candidate recorded says so", () => {
    const html = render({
      rc: null,
      summary: { repos: 0, passing: 0, failing: 0, no_result: 0 },
      repos: [],
    });
    expect(html).toContain(
      "No release candidate has been recorded for downstream validation yet."
    );
    expect(html).toContain(": PyTorch 2.16.0<");
    expect(html).not.toContain("<table");
  });

  test("a release candidate with no repos listed says so", () => {
    const html = render({
      rc: "rc10",
      summary: { repos: 0, passing: 0, failing: 0, no_result: 0 },
      repos: [],
    });
    expect(html).toContain("No downstream repos are listed for RC10 yet.");
    expect(html).not.toContain("<table");
  });

  test("renders unsafe links as text", () => {
    const html = render({
      ...reported,
      repos: [
        {
          ...failed,
          run_url: "javascript:alert(1)",
          hud_url: "javascript:alert(2)",
          failing_jobs: [{ name: "Unsafe job", url: "data:text/html,unsafe" }],
        },
      ],
    });
    expect(html).toContain("Unsafe job");
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain("data:text/html");
  });

  test("loading, a failed load and an unknown release", () => {
    expect(
      renderToStaticMarkup(
        <ReleaseCrcrPageContent
          version="2.16.0"
          crcr={resource<ReleaseCrcr>(undefined)}
          index={resource(index)}
        />
      )
    ).toContain("Loading release data");

    const failedLoad = render(undefined, { info: "The database is busy" });
    expect(failedLoad).toContain(
      "Could not load downstream validation for release 2.16.0"
    );
    expect(failedLoad).toContain("The database is busy");
    expect(failedLoad).toContain("Retry");

    const missing = render(
      undefined,
      { status: 404, code: "not_found" },
      "9.9.9"
    );
    expect(missing).toContain("Release 9.9.9 not found");
    expect(missing).toContain("Known: 2.16.0");
  });
});
