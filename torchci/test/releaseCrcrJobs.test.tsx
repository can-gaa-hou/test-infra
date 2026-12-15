import type {
  CrcrRepo,
  ReleaseCrcr,
  ReleaseIndex,
} from "lib/api/releases/types";
import type { ReleaseResource } from "lib/releasePortal/api";
import { ReleaseCrcrPageContent } from "pages/release/[version]/crcr";
import { act, create, ReactTestRenderer } from "react-test-renderer";

// next/link observes the viewport with `self`, which the node test environment lacks; the
// links are not under test, so a plain anchor stands in.
jest.mock("next/link", () => {
  const { createElement, forwardRef } = require("react");
  const Link = forwardRef(function Link(
    { href, children, ...rest }: any,
    ref: any
  ) {
    return createElement("a", { ...rest, href, ref }, children);
  });
  return { __esModule: true, default: Link };
});

// The "+N more" button of a failed repo's failing jobs: it shows the rest of the jobs, and
// folds them again.

function resource<Answer>(data: Answer): ReleaseResource<Answer> {
  return {
    data,
    error: undefined,
    isLoading: false,
    retry: async () => {},
  };
}

const index: ReleaseIndex = {
  active: [],
  releases: [],
  pagination: { next: null, previous: null },
};

function crcrWithJobs(count: number): ReleaseCrcr {
  const repo: CrcrRepo = {
    repo: "vllm-project/vllm",
    level: "L2",
    rc: "rc9",
    result: "failed",
    summary: `${count} of 212 jobs failed`,
    failing_jobs: Array.from({ length: count }, (_, i) => ({
      name: `Job ${i + 1}`,
      url: `https://github.com/vllm-project/vllm/actions/runs/1/job/${i + 1}`,
    })),
    owner: "vLLM CI oncall",
    run_url: "https://github.com/vllm-project/vllm/actions/runs/1",
    finished_at: "2026-10-29T10:12:00Z",
    hud_url: null,
  };
  return {
    rc: "rc9",
    summary: { repos: 1, passing: 0, failing: 1, no_result: 0 },
    repos: [repo],
  };
}

function mount(count: number): ReactTestRenderer {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <ReleaseCrcrPageContent
        version="2.16.0"
        crcr={resource(crcrWithJobs(count))}
        index={resource(index)}
      />
    );
  });
  return renderer;
}

// The names of the failing jobs on the page, in order.
function jobNames(renderer: ReactTestRenderer): string[] {
  return renderer.root
    .findAll(
      (node) =>
        node.type === "a" &&
        typeof node.props.href === "string" &&
        node.props.href.includes("/job/")
    )
    .map((link) => link.props.href.replace(/^.*\/job\//, ""))
    .map((id) => `Job ${id}`);
}

function moreButton(renderer: ReactTestRenderer) {
  return renderer.root.findAllByType("button");
}

describe("a failed repo's failing jobs", () => {
  test("show the first three, and the rest after +N more", () => {
    const renderer = mount(5);
    expect(jobNames(renderer)).toEqual(["Job 1", "Job 2", "Job 3"]);
    const [button] = moreButton(renderer);
    expect(button.props["aria-expanded"]).toBe(false);
    expect(button.children).toEqual(["+2 more"]);

    act(() => {
      button.props.onClick();
    });

    expect(jobNames(renderer)).toEqual([
      "Job 1",
      "Job 2",
      "Job 3",
      "Job 4",
      "Job 5",
    ]);
    const [expanded] = moreButton(renderer);
    expect(expanded.props["aria-expanded"]).toBe(true);
    expect(expanded.children).toEqual(["show less"]);
  });

  test("fold again on show less", () => {
    const renderer = mount(5);
    act(() => {
      moreButton(renderer)[0].props.onClick();
    });
    act(() => {
      moreButton(renderer)[0].props.onClick();
    });
    expect(jobNames(renderer)).toEqual(["Job 1", "Job 2", "Job 3"]);
    expect(moreButton(renderer)[0].children).toEqual(["+2 more"]);
  });

  test("three jobs have no button", () => {
    const renderer = mount(3);
    expect(jobNames(renderer)).toEqual(["Job 1", "Job 2", "Job 3"]);
    expect(moreButton(renderer)).toHaveLength(0);
  });
});
