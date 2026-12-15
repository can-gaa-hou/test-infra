import {
  Alert,
  Box,
  Chip,
  Grid,
  Link,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { alpha, type Theme } from "@mui/material/styles";
import {
  ReleaseLoadError,
  ReleaseLoading,
  ReleaseNotFound,
  ReleasePage,
} from "components/release/ReleasePage";
import type {
  CrcrRepo,
  ReleaseCrcr,
  ReleaseIndex,
} from "lib/api/releases/types";
import {
  isReleaseNotFound,
  releaseIndexUrlForNotFound,
  ReleaseResource,
  useReleaseResource,
} from "lib/releasePortal/api";
import { isSafeReleaseUrl } from "lib/releasePortal/url";
import Head from "next/head";
import NextLink from "next/link";
import { useRouter } from "next/router";
import { Fragment, ReactNode, useState } from "react";

// Screen D of the release portal, as its mockup draws it: the title, the back, dashboard
// and allowlist links, the one-line description and the informational note, three stat
// cards, and a table with a row for each downstream repo, problems first.

// The allowlist the CRCR relay reads, in pytorch/pytorch (pages/api/crcr/allowlist.ts).
const ALLOWLIST_URL =
  "https://github.com/pytorch/pytorch/blob/main/.github/allowlist.yml";

// How many failing jobs a repo's row names before the rest fold behind "+N more": a
// repo that fails dozens of jobs would otherwise fill the page with its detail row.
const FAILING_JOBS_SHOWN = 3;

const RESULT_DISPLAY = {
  failed: { glyph: "✕", label: "Failed", color: "error.main" },
  no_result: { glyph: "○", label: "No result", color: "warning.main" },
  passed: { glyph: "●", label: "Passed", color: "success.main" },
} as const;

function routeVersion(
  value: string | string[] | undefined
): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function finishedLabel(finishedAt: string): string {
  const date = new Date(finishedAt);
  if (Number.isNaN(date.getTime())) {
    return "Not reported";
  }
  return `${new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(date)} UTC`;
}

// The mockup marks a link to somewhere else with an arrow.
function Arrow() {
  return <span aria-hidden="true"> ↗</span>;
}

// A link when the API gave a safe URL, the bare text otherwise.
function SafeLink({
  url,
  children,
}: {
  url: string | null;
  children: ReactNode;
}) {
  return isSafeReleaseUrl(url) ? (
    <Link href={url} rel="noreferrer" target="_blank" underline="hover">
      {children}
      <Arrow />
    </Link>
  ) : (
    <span>{children}</span>
  );
}

// The repo's CRCR HUD page for this release: the API's own link when it has one, else
// the repo's page under /crcr, asked for the release's runs (event=release).
function RepoLink({ repo, version }: { repo: CrcrRepo; version: string }) {
  if (isSafeReleaseUrl(repo.hud_url)) {
    return <SafeLink url={repo.hud_url}>{repo.repo}</SafeLink>;
  }
  const [org, name, ...rest] = repo.repo.split("/");
  if (!org || !name || rest.length > 0) return <span>{repo.repo}</span>;
  return (
    <Link
      component={NextLink}
      href={`/crcr/${encodeURIComponent(org)}/${encodeURIComponent(
        name
      )}?event=release&version=${encodeURIComponent(version)}`}
      underline="hover"
    >
      {repo.repo}
      <Arrow />
    </Link>
  );
}

// A light pill of the palette's own info colour, so it reads in the light and the dark
// theme.
function LevelPill({ level }: { level: string }) {
  return (
    <Chip
      label={level}
      size="small"
      sx={{
        bgcolor: (theme: Theme) => alpha(theme.palette.info.main, 0.16),
        color: (theme: Theme) =>
          theme.palette.mode === "dark"
            ? theme.palette.info.light
            : theme.palette.info.dark,
        fontWeight: 700,
      }}
    />
  );
}

type StatTone = "default" | "good" | "alert" | "warn";

const STAT_COLOR: Record<StatTone, string> = {
  default: "text.primary",
  good: "success.main",
  alert: "error.main",
  warn: "warning.main",
};

function StatCard({
  label,
  value,
  caption,
  tone = "default",
}: {
  label: string;
  value: ReactNode;
  caption: string;
  tone?: StatTone;
}) {
  const alert = tone === "alert";
  return (
    <Paper
      data-testid={alert ? "crcr-stat-alert" : "crcr-stat"}
      sx={{
        borderColor: alert ? "error.main" : undefined,
        borderWidth: alert ? 2 : 1,
        p: 1.5,
        textAlign: "center",
      }}
      variant="outlined"
    >
      <Typography color="text.secondary" component="div" variant="caption">
        {label}
      </Typography>
      <Typography
        component="div"
        fontWeight={700}
        sx={{ color: STAT_COLOR[tone] }}
        variant="h4"
      >
        {value}
      </Typography>
      <Typography color="text.secondary" component="div" variant="caption">
        {caption}
      </Typography>
    </Paper>
  );
}

function EvidenceCell({ repo }: { repo: CrcrRepo }) {
  if (repo.run_url === null) {
    return (
      <Typography color="text.secondary" variant="body2">
        {repo.result === "no_result" ? "—" : "Run unavailable"}
      </Typography>
    );
  }
  return <SafeLink url={repo.run_url}>CRCR run</SafeLink>;
}

function LastRunCell({ repo }: { repo: CrcrRepo }) {
  if (repo.finished_at === null) {
    return (
      <Typography color="text.secondary" variant="body2">
        {repo.result === "no_result" ? "—" : "Not reported"}
      </Typography>
    );
  }
  return (
    <time dateTime={repo.finished_at}>{finishedLabel(repo.finished_at)}</time>
  );
}

// The failing jobs of a repo's detail row: the first few, and a button to show the rest
// (and to fold them again) when there are more.
function FailingJobs({ jobs }: { jobs: CrcrRepo["failing_jobs"] }) {
  const [expanded, setExpanded] = useState(false);
  if (jobs.length === 0) {
    return (
      <Typography color="text.secondary" variant="body2">
        job details not reported
      </Typography>
    );
  }
  const hidden = jobs.length - FAILING_JOBS_SHOWN;
  const shown =
    expanded || hidden <= 0 ? jobs : jobs.slice(0, FAILING_JOBS_SHOWN);
  return (
    <>
      {shown.map((job, position) => (
        <SafeLink key={`${job.name}-${position}`} url={job.url}>
          {job.name}
        </SafeLink>
      ))}
      {hidden > 0 && (
        <Link
          aria-expanded={expanded}
          component="button"
          onClick={() => setExpanded(!expanded)}
          type="button"
          underline="hover"
        >
          {expanded ? "show less" : `+${hidden} more`}
        </Link>
      )}
    </>
  );
}

function RepoRows({ repo, version }: { repo: CrcrRepo; version: string }) {
  const display = RESULT_DISPLAY[repo.result];
  const failed = repo.result === "failed";
  // The failing jobs, and who owns them. A repo with no result has no jobs, but whoever
  // owns it is who to ask.
  const hasDetail =
    failed || (repo.result === "no_result" && repo.owner !== null);
  // The palette's own error colour, so it reads in the light and the dark theme.
  const tint = (theme: Theme) =>
    failed ? alpha(theme.palette.error.main, 0.06) : undefined;

  return (
    <Fragment>
      <TableRow
        sx={{
          bgcolor: tint,
          // The detail row below belongs to this one.
          "& > td": { borderBottom: hasDetail ? 0 : undefined },
        }}
      >
        <TableCell>
          <RepoLink repo={repo} version={version} />
        </TableCell>
        <TableCell>
          <LevelPill level={repo.level} />
        </TableCell>
        <TableCell>{repo.rc}</TableCell>
        <TableCell>
          <Box component="span" sx={{ color: display.color }}>
            <span aria-hidden="true">{display.glyph} </span>
            {display.label}
          </Box>
        </TableCell>
        <TableCell>{repo.summary}</TableCell>
        <TableCell>
          <EvidenceCell repo={repo} />
        </TableCell>
        <TableCell>
          <LastRunCell repo={repo} />
        </TableCell>
      </TableRow>
      {hasDetail && (
        <TableRow sx={{ bgcolor: tint }}>
          <TableCell colSpan={7}>
            <Stack
              alignItems="baseline"
              direction="row"
              flexWrap="wrap"
              gap={1.5}
            >
              {failed && (
                <>
                  <Typography
                    color="text.secondary"
                    component="span"
                    fontWeight={600}
                    variant="body2"
                  >
                    failing jobs:
                  </Typography>
                  <FailingJobs jobs={repo.failing_jobs} />
                </>
              )}
              {repo.owner !== null && (
                <Typography color="text.secondary" variant="body2">
                  {failed ? "· " : ""}owner: {repo.owner}
                </Typography>
              )}
            </Stack>
          </TableCell>
        </TableRow>
      )}
    </Fragment>
  );
}

function CrcrResults({
  version,
  crcr,
}: {
  version: string;
  crcr: ReleaseCrcr;
}) {
  if (crcr.rc === null) {
    return (
      <Alert severity="info">
        No release candidate has been recorded for downstream validation yet.
      </Alert>
    );
  }
  if (crcr.repos.length === 0) {
    return (
      <Alert severity="info">
        No downstream repos are listed for {crcr.rc.toUpperCase()} yet.
      </Alert>
    );
  }
  return (
    <TableContainer>
      <Table
        aria-label={`Downstream validation for release ${version}`}
        size="small"
      >
        <TableHead>
          <TableRow sx={{ "& th": { fontWeight: 700 } }}>
            <TableCell>Repo</TableCell>
            <TableCell>Level</TableCell>
            <TableCell>RC</TableCell>
            <TableCell>Result</TableCell>
            <TableCell>Summary</TableCell>
            <TableCell>Evidence</TableCell>
            <TableCell>Last run</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {crcr.repos.map((repo) => (
            <RepoRows key={repo.repo} repo={repo} version={version} />
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

export function ReleaseCrcrPageContent({
  version,
  crcr,
  index,
}: {
  version: string | undefined;
  crcr: ReleaseResource<ReleaseCrcr>;
  index: ReleaseResource<ReleaseIndex>;
}) {
  if (version === undefined) {
    return <ReleaseLoading title="Downstream validation" rows={2} />;
  }

  if (crcr.error !== undefined && crcr.data === undefined) {
    if (isReleaseNotFound(crcr.error)) {
      return (
        <ReleaseNotFound
          version={version}
          knownVersions={
            index.data?.releases.map((release) => release.version) ?? []
          }
        />
      );
    }
    return (
      <ReleaseLoadError
        resource={`downstream validation for release ${version}`}
        error={crcr.error}
        onRetry={crcr.retry}
      />
    );
  }
  if (crcr.data === undefined) {
    return (
      <ReleaseLoading
        title={`Downstream validation : PyTorch ${version}`}
        rows={4}
      />
    );
  }

  const results = crcr.data;
  const { summary } = results;
  return (
    <ReleasePage>
      <Stack spacing={1.5}>
        <Typography component="h1" variant="h4">
          Downstream validation
          <Typography
            component="span"
            sx={{ color: "text.secondary", fontWeight: 300, mx: 1 }}
            variant="h4"
          >
            : PyTorch {version}
            {results.rc === null ? "" : ` ${results.rc}`}
          </Typography>
        </Typography>
        <Stack direction="row" flexWrap="wrap" gap={3}>
          <Link
            component={NextLink}
            href={`/release/${encodeURIComponent(version)}`}
            underline="hover"
          >
            ← Back to PyTorch {version}
          </Link>
          <Link component={NextLink} href="/crcr" underline="hover">
            CRCR dashboard
            <Arrow />
          </Link>
          <Link
            href={ALLOWLIST_URL}
            rel="noreferrer"
            target="_blank"
            underline="hover"
          >
            Allowlist
            <Arrow />
          </Link>
        </Stack>
        <Typography color="text.secondary" variant="body2">
          CI results from every downstream repo that has opted in to release
          runs (L2 and above, with release in its allowlist events), for the
          current RC. A repo that has not reported yet is listed as No result.
          Problems sort first.
        </Typography>
        <Alert
          icon={false}
          severity="info"
          sx={{
            border: 1,
            borderColor: (theme: Theme) => alpha(theme.palette.info.main, 0.3),
          }}
        >
          <strong>Informational.</strong> A downstream failure does not block
          the release. Each downstream repo owns its failures; the release
          manager makes the go/no-go call.
        </Alert>
      </Stack>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: summary.no_result > 0 ? 3 : 4 }}>
          <StatCard
            caption="L2 and above"
            label="Downstream repos"
            value={summary.repos}
          />
        </Grid>
        <Grid size={{ xs: 12, sm: summary.no_result > 0 ? 3 : 4 }}>
          <StatCard
            caption={results.rc ?? "no candidate yet"}
            label="Passing"
            tone={summary.passing > 0 ? "good" : "default"}
            value={summary.passing}
          />
        </Grid>
        <Grid size={{ xs: 12, sm: summary.no_result > 0 ? 3 : 4 }}>
          <StatCard
            caption={summary.failing > 0 ? "needs a look" : "no failures"}
            label="Failing"
            tone={summary.failing > 0 ? "alert" : "default"}
            value={summary.failing}
          />
        </Grid>
        {summary.no_result > 0 && (
          <Grid size={{ xs: 12, sm: 3 }}>
            <StatCard
              caption="reported nothing"
              label="No result"
              tone="warn"
              value={summary.no_result}
            />
          </Grid>
        )}
      </Grid>

      <CrcrResults crcr={results} version={version} />
    </ReleasePage>
  );
}

export default function ReleaseCrcrPage() {
  const router = useRouter();
  const version = routeVersion(router.query.version);
  const crcr = useReleaseResource<ReleaseCrcr>(
    version === undefined
      ? null
      : `/api/releases/${encodeURIComponent(version)}/crcr`
  );
  const index = useReleaseResource<ReleaseIndex>(
    releaseIndexUrlForNotFound(version, crcr)
  );

  return (
    <>
      <Head>
        <title>
          {version === undefined
            ? "Release Downstream Validation | PyTorch CI HUD"
            : `Release ${version} Downstream Validation | PyTorch CI HUD`}
        </title>
      </Head>
      <ReleaseCrcrPageContent version={version} crcr={crcr} index={index} />
    </>
  );
}
