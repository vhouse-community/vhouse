"use client";

import { TelegramInvite } from "./telegram-invite";
import { useMcpEndpoint } from './use-mcp-endpoint';
import { useEffect, useRef, useState, type FormEvent, type ComponentProps } from "react";
import { Check, Copy, Clock3, Globe2, LockKeyhole, Cloud, Github, Rocket, ArrowUpRight, RefreshCw, Unplug, Terminal } from "lucide-react";
import { api } from "../../lib/api";
import { useLocale, useTranslator } from "../ui/locale-provider";
import Link from "../ui/locale-link";
import { FilterSelect } from "../ui/select";
import { LoadingIndicator } from "../ui/loading-indicator";
import { isApiStatus, LoadError, Page, Status, useResource } from "./shared";
import { agentSetupPrompt, type DeploymentRoute } from "../../lib/agent-tasks";
import css from "./deployments.module.css";

type Host = "railway" | "cloudflare";
type Provider = Host | "github";
type Run = { id: string; status: string; url: string | null; errorCode: string | null; createdAt: string };
type Target = { serviceRole?: "fullstack" | "web" | "api"; id: string; projectId: string; name: string; provider: Host; repository: string; branch: string; activeRunId: string | null; runs: Run[] };
type Overview = {
  connections: Array<{ provider: Provider; configured: boolean; connection: { label: string } | null; installUrl: string | null }>;
  projects: Array<{ id: string; name: string; slug: string; repositoryUrl: string | null }>;
  targets: Target[];
  previewLinks?: {projectId: string; url: string; expiresAt: string}[];
  workerLinks?: {projectId: string; url: string}[];
};
type Repo = { id: number; fullName: string; defaultBranch: string; installationId: number };
type Named = { id: string; name: string };
type RailwayProject = Named & { environments: Named[] };
const providerName = { github: "GitHub", railway: "Railway", cloudflare: "Cloudflare" };
const statusNames: Record<string, string> = { queued: "Queued", submitting: "Preparing deployment", building: "Building", succeeded: "Live", failed: "Failed", needs_attention: "Needs attention" };
const failureNames: Record<string, string> = {
  railway_repository_access_required: "Authorize the Railway GitHub App for this repository in Railway's account settings, then deploy again. Reconnecting V-House alone does not grant Railway repository access.",
  railway_service_limit_reached: "Railway's current plan cannot provision more resources for this account. Upgrade the Railway plan or free up resources in Railway, then retry the deployment.",
  railway_workspace_required: "Select an existing Railway project and environment when your account has multiple workspaces or no workspace access.",
  oauth_invalid_scope: "The hosting connection requests permissions that are not registered for this OAuth app. Contact the V-House administrator.",
  oauth_invalid_request: "The hosting provider rejected the OAuth request. Check the app callback and configuration.",
  oauth_provider_rejected: "The hosting provider rejected authorization. Check the account and OAuth app configuration.",
  reconnect_required: "Reconnect your hosting account to continue.",
  provider_network_blocked: "The hosting provider blocked requests from the V-House server network. Contact the provider to allow this server before reconnecting.",
  provider_permission_required: "Your hosting account needs permission to access this resource.",
  hosting_account_changed: "Reconnect the original hosting account for this service.",
  worker_name_in_use: "That Worker name is already in use. Choose a new name.",
  submission_uncertain: "Check the hosting dashboard before deploying again. The previous request may have been accepted.",
  build_failed: "The build failed. Open the logs to see what happened.",
  provider_rate_limited: "The hosting service is busy. Wait a little and try again.",
  different_account_connected: "Disconnect the previous account before connecting a different one.",
  deployment_in_progress: "Wait for active deployments to finish before reconnecting.",
};
function failureName(code: string) { return Object.hasOwn(failureNames, code) ? failureNames[code] : undefined; }
function errorMessage(error: unknown) {
  if (error && typeof error === "object" && "payload" in error) {
    const payload = error.payload as { code?: string } | undefined;
    if (payload?.code && failureName(payload.code)) return failureName(payload.code)!;
  }
  return error instanceof Error ? error.message : "Could not complete the deployment request. Try again.";
}

export function Deployments({ initialProject, connectionResult }: { initialProject: string; connectionResult: string }) {
  const t = useTranslator();
  const locale = useLocale();
  const [data, setData] = useState<Overview>();
  const [error, setError] = useState<unknown>();
  const [attempt, setAttempt] = useState(0);
  const [projectId, setProjectId] = useState("");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [logRun, setLogRun] = useState("");
  const requestKeys = useRef(new Map<string, string>());
  const hasActive = data?.targets.some(target => target.activeRunId) ?? false;
  useEffect(() => {
    const controller = new AbortController();
    api<Overview>("/deployments", { signal: controller.signal }).then(value => {
      if (controller.signal.aborted) return;
      setData(value); setError(undefined);
      setProjectId(current => current || value.projects.find(project => project.slug === initialProject || project.id === initialProject)?.id || value.projects[0]?.id || "");
    }, reason => { if (!controller.signal.aborted) setError(reason); });
    return () => controller.abort();
  }, [attempt, initialProject]);
  useEffect(() => {
    const refresh = () => setAttempt(value => value + 1);
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);
  useEffect(() => {
    if (!hasActive) return;
    const timer = setInterval(() => { if (!document.hidden) setAttempt(value => value + 1); }, 15_000);
    return () => clearInterval(timer);
  }, [hasActive]);
  async function act(key: string, operation: () => Promise<unknown>) {
    if (busy) return;
    setBusy(key); setMessage("");
    try { await operation(); setAttempt(value => value + 1); }
    catch (reason) { setMessage(errorMessage(reason)); }
    finally { setBusy(""); }
  }
  async function connect(provider: Provider) {
    await act(provider, async () => {
      const { url } = await api<{ url: string }>(`/deployments/connections/${provider}/authorize`, { method: "POST", body: JSON.stringify({ project: projectId || undefined, locale }) });
      window.location.assign(url);
    });
  }
  function deploy(target: Target) {
    let requestKey = requestKeys.current.get(target.id);
    if (!requestKey) { requestKey = crypto.randomUUID(); requestKeys.current.set(target.id, requestKey); }
    void act(target.id, async () => {
      await api(`/deployments/targets/${target.id}/deploy`, { method: "POST", body: JSON.stringify({ requestKey }) });
      requestKeys.current.delete(target.id);
    });
  }
  const selectedProject = data?.projects.find(project => project.id === projectId);
  const [picked, setPicked] = useState(false);
  const requestedProject = picked ? selectedProject : data?.projects.find(project => project.id === initialProject || project.slug === initialProject);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!data?.previewLinks?.length) return;
    const timer = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(timer);
  }, [data?.previewLinks]);
  const links = [...(data?.previewLinks ?? []).filter(item => Date.parse(item.expiresAt) > now), ...(data?.workerLinks ?? [])];
  return <Page wide title={t("Deployments")} description={t("Get a public link through your assistant.")} icon={<Rocket aria-hidden size={28} />}>
    {links.map(item => {
      const match = data?.projects.find(project => project.id === item.projectId);
      const expiry = "expiresAt" in item && typeof item.expiresAt === "string" ? item.expiresAt : null;
      return <div key={item.projectId+item.url} className={css.result}>
        <Globe2 aria-hidden size={22}/><div><strong><bdi>{match?.name}</bdi></strong>
        <small>{expiry ? t("Temporary preview until {time} Tehran time", { time: new Date(expiry).toLocaleTimeString(locale, {hour:"2-digit",minute:"2-digit",timeZone:"Asia/Tehran",hour12:false}) }) : t("Live")}</small></div>
        {match && <Link className="button" href={`/projects/${match.slug}`}>{t("View project")}</Link>}
        <a className="button primary" href={item.url} target="_blank" rel="noreferrer">{t(expiry ? "Open preview" : "Open live app")}<ArrowUpRight size={16} aria-hidden /></a>
      </div>;
    })}
    {!picked && requestedProject && <TelegramInvite projectName={requestedProject.name} />}
    <DeploymentWelcome key={requestedProject?.id} projectId={requestedProject?.id ?? ""} loading={Boolean(initialProject && !data && !error)} projectName={requestedProject?.name ?? ""} repositoryUrl={requestedProject?.repositoryUrl ?? ""} />
    {isApiStatus(error, 401) ? <Status><Link href="/login?next=%2Fdeployments">{t("Sign in to manage deployments.")}</Link></Status> : !data ? error ? <LoadError onRetry={() => setAttempt(v => v + 1)}>{t("Could not load deployments.")}</LoadError> : <LoadingIndicator label={t("Loading deployments…")} /> : <>
      {connectionResult && <Status error={connectionResult !== "connected"}>{t(connectionResult === "connected" ? "Account connected. You can now configure a deployment." : connectionResult === "cancelled" ? "Connection cancelled. Your existing connections are unchanged." : failureName(connectionResult) || "Could not connect the account. Start again from V-House.")}</Status>}
      {message && <Status error>{t(message)}</Status>}
      {error && <LoadError onRetry={() => setAttempt(v => v + 1)}>{t("Could not refresh deployments. Your form has been kept.")}</LoadError>}

      <details className={css.accountsSection} open={Boolean(connectionResult)}>
        <summary>{t("Manage hosting and GitHub connections")}</summary>
        <p className={css.note}>{t("Only connect accounts your assistant needs. Manual deployments use GitHub and one host. Provider usage limits and charges may apply.")}</p>
        <div className={css.accounts}>{data.connections.map(item => <article key={item.provider} className={css.account}>
          <div className={css.accountTitle}>{item.provider === "github" ? <Github aria-hidden size={22} /> : <Cloud aria-hidden size={22} />}<h3>{providerName[item.provider]}</h3></div>
          <p>{item.connection ? <bdi>{item.connection.label}</bdi> : t(item.configured ? "Not connected" : "Connection not enabled yet")}</p>
          <div className={css.actions}>
            <button type="button" className={`button ${!item.connection ? "primary" : ""}`} disabled={!item.configured || Boolean(busy)} onClick={() => void connect(item.provider)}>{t(item.connection ? "Reconnect" : "Connect account")}</button>
            {item.connection && <button className="button" type="button" disabled={Boolean(busy)} aria-label={t("Disconnect {provider}", { provider: providerName[item.provider] })} onClick={() => {
              if (window.confirm(t("Disconnect this account? Hosted applications will keep running."))) void act(item.provider, () => api(`/deployments/connections/${item.provider}`, { method: "DELETE" }));
            }}><Unplug aria-hidden size={16} /><span>{t("Disconnect")}</span></button>}
          </div>
          {item.provider === "github" && item.installUrl && <a href={item.installUrl} target="_blank" rel="noreferrer" className={css.providerLink}>{t("Choose repositories on GitHub")}<ArrowUpRight aria-hidden size={15} /></a>}
        </article>)}</div>
      </details>
      {data.projects.length > 0 && <details className={css.manual} open={Boolean(initialProject && data.connections.some(item => item.provider === "github" && item.connection)) || hasActive}><summary>{t("Manual setup and service history")}</summary>
        <div className={css.projectSelect}><DeploymentSelect variant="field" label={t("Project")} value={projectId} onChange={id => {setPicked(true); setProjectId(id);}} options={data.projects.map(project => [project.id, project.name])} /></div>
        <ApplicationLaunch key={projectId} projectId={projectId} targets={data.targets.filter(target => target.projectId === projectId)} />
        <div className={css.workspace}>
          <section aria-labelledby="new-service" className={css.setup}>
            <div className={css.sectionHeading}><span className={css.step}>01</span><div><h2 id="new-service">{t("Add a deployment service")}</h2><p>{t("Connect a repository to a hosting destination.")}</p></div></div>
            {data.connections.find(item => item.provider === "github")?.connection ? <DeploymentForm key={projectId} projectId={projectId} projectName={selectedProject?.name ?? ""} connections={data.connections} onAdded={() => setAttempt(v => v + 1)} /> : <Status>{t("Connect GitHub and grant access to the repositories you want to deploy.")}</Status>}
          </section>
          <section aria-labelledby="deployment-services" className={css.services}>
            <div className={css.sectionHeading}><span className={css.step}>02</span><div><h2 id="deployment-services">{t("Deployment services")}</h2><p>{t("Follow each service from source to a live URL.")}</p></div><button className="button" type="button" aria-label={t("Refresh deployments")} onClick={() => setAttempt(v => v + 1)}><RefreshCw aria-hidden size={16} /></button></div>
            {data.targets.filter(target => target.projectId === projectId).map(target => <article className={css.target} key={target.id}>
              <div className={css.targetHeading}><h3><bdi>{target.name}</bdi></h3><span>{providerName[target.provider]}</span></div>
              <p className={css.source} dir="ltr"><Github aria-hidden size={14} />{target.repository}<span> / </span>{target.branch}</p>
              <details className={css.pastRuns}><summary>{t("Advanced service actions")}</summary><div className={css.actions}><button type="button" className="button" disabled={Boolean(target.activeRunId) || Boolean(busy)} onClick={() => deploy(target)}><Rocket aria-hidden size={16} />{t(target.activeRunId ? "Deployment in progress" : "Deploy")}</button>
              <button type="button" className="button" disabled={Boolean(target.activeRunId) || Boolean(busy)} onClick={() => {
                if (window.confirm(t("Remove this service from V-House? Its hosted application will keep running."))) void act(target.id, () => api(`/deployments/targets/${target.id}`, { method: "DELETE" }));
              }}>{t("Remove connection")}</button></div></details>
              {!target.runs.length && <p className={css.note}>{t("Ready to deploy. No hosting resources are created until you press Deploy.")}</p>}
              <DeploymentHistory runs={target.runs} locale={locale} logRun={logRun} onToggleLogs={id=>setLogRun(value=>value===id?"":id)} />
            </article>)}
            {!data.targets.some(target => target.projectId === projectId) && <Status>{t("No deployment services yet. Add your first service to get started.")}</Status>}
          </section>
        </div>
      </details>}
    </>}
  </Page>;
}

function DeploymentForm({ projectId, projectName, connections, onAdded }: { projectId: string; projectName: string; connections: Overview["connections"]; onAdded: () => void }) {
  const t = useTranslator();
  const [provider, setProvider] = useState<Host>("railway");
  const [serviceRole, setServiceRole] = useState("fullstack");
  const [inspection, setInspection] = useState<{fullStackDetected:boolean;components:Array<{name:string;role:string;rootDirectory:string;buildCommand:string;startCommand:string;framework:string}>}>();
  const [inspecting, setInspecting] = useState(false);
  const [rootDirectory,setRootDirectory]=useState("/");
  const [buildCommand,setBuildCommand]=useState("");
  const [startCommand,setStartCommand]=useState("");
  const [installation, setInstallation] = useState("");
  const [installationPage, setInstallationPage] = useState(1);
  const [repoPage, setRepoPage] = useState(1);
  const [repository, setRepository] = useState("");
  const [branchPage, setBranchPage] = useState(1);
  const [branch, setBranch] = useState("");
  const [destination, setDestination] = useState("");
  const [accountPage, setAccountPage] = useState(1);
  const [environment, setEnvironment] = useState("");
  const [buildToken, setBuildToken] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const connected = Boolean(connections.find(item => item.provider === provider)?.connection);
  const installations = useResource<{ items: Array<{ id: number; name: string }>; hasMore: boolean }>(`/deployments/github/installations?page=${installationPage}`, attempt);
  const repos = useResource<{ items: Repo[]; hasMore: boolean }>(installation ? `/deployments/github/repositories?installationId=${installation}&page=${repoPage}` : null, attempt);
  const branches = useResource<{ items: string[]; hasMore: boolean }>(repository ? `/deployments/github/branches?repository=${encodeURIComponent(repository)}&page=${branchPage}` : null, attempt);
  const destinations = useResource<{ projects?: RailwayProject[]; accounts?: Named[]; hasMore?: boolean }>(connected ? `/deployments/destinations/${provider}?page=${accountPage}` : null, attempt);
  const tokens = useResource<{ tokens: Named[] }>(connected && provider === "cloudflare" && destination ? `/deployments/destinations/cloudflare?accountId=${destination}` : null, attempt);
  const selectedProject = destinations.data?.projects?.find(project => project.id === destination);
  const dataError = installations.error || repos.error || branches.error || destinations.error || tokens.error;
  useEffect(() => { if (installations.data?.items.length === 1) setInstallation(String(installations.data.items[0].id)); }, [installations.data]);
  function chooseRepository(value: string) {
    setRepository(value); setBranchPage(1); setInspection(undefined);
    setBranch(repos.data?.items.find(repo => repo.fullName === value)?.defaultBranch ?? "");
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    setSaving(true); setError("");
    try {
      const variables: Record<string, string> = {};
      for (const line of String(fields.get("variables") ?? "").split(/\r?\n/)) {
        if (!line.trim()) continue;
        const index = line.indexOf("=");
        if (index < 1 || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(line.slice(0, index).trim())) throw new Error("Use one NAME=value per line for environment variables.");
        variables[line.slice(0, index).trim()] = line.slice(index + 1);
      }
      await api("/deployments/targets", { method: "POST", body: JSON.stringify({ projectId, provider, name: String(fields.get("name")), repository, installationId: Number(installation), branch,
        config: { serviceRole, rootDirectory: String(fields.get("rootDirectory") || "/"), buildCommand: String(fields.get("buildCommand") || ""), startCommand: String(fields.get("startCommand") || ""), variables,
          ...(provider === "railway" && fields.get("healthcheckPath") ? { healthcheckPath: String(fields.get("healthcheckPath")) } : {}),
          ...(provider === "railway" ? destination && destination !== "new" ? { railwayProjectId: destination, railwayEnvironmentId: environment } : {} : { cloudflareAccountId: destination, cloudflareWorkerName: String(fields.get("workerName")), cloudflareBuildTokenId: buildToken }),
        },
      }) });
      const secretField = form.elements.namedItem("variables");
      if (secretField instanceof HTMLTextAreaElement) secretField.value = "";
      onAdded();
    } catch (reason) { setError(errorMessage(reason)); }
    finally { setSaving(false); }
  }
  async function inspect() {
    setInspecting(true); setError("");
    try { setInspection(await api(`/deployments/inspect?repository=${encodeURIComponent(repository)}&branch=${encodeURIComponent(branch)}`)); }
    catch (reason) { setError(errorMessage(reason)); }
    finally { setInspecting(false); }
  }
  function useComponent(component: NonNullable<typeof inspection>["components"][number]) {
    setServiceRole(component.role === "application" ? "fullstack" : component.role === "unknown" ? "fullstack" : component.role);
    setRootDirectory(component.rootDirectory); setBuildCommand(component.buildCommand); setStartCommand(component.startCommand);
  }
  return <form className={css.form} onSubmit={submit}>
    {error && <Status error>{t(error)}</Status>}
    {Boolean(dataError) && <LoadError onRetry={() => setAttempt(v => v + 1)}>{t(errorMessage(dataError))}</LoadError>}
    <DeploymentSelect variant="field" label={t("Hosting service")} value={provider} onChange={value => { setProvider(value as Host); setDestination(""); setEnvironment(""); setBuildToken(""); setAccountPage(1); }} options={[["railway", "Railway"], ["cloudflare", "Cloudflare"]]} />
    <p className={css.providerAdvice}>{t(provider === "railway" ? "Recommended for a complete application: website, API and database in your own Railway account." : "Cloudflare is for compatible Workers apps. For a separate backend, include its API service in the application deployment below.")}</p>
    {!connected ? <Status>{t("Connect this hosting account above to continue.")}</Status> : <>
      <label>{t("Service name")}<input name="name" defaultValue={projectName} required maxLength={80} /></label>
      <DeploymentSelect variant="field" name="installation" required label={t("GitHub account or organization")} value={installation} onChange={value => { setInstallation(value); setRepoPage(1); chooseRepository(""); }} options={[["", t("Choose an account")], ...(installations.data?.items ?? []).map(item => [String(item.id), item.name] as const)]} />
      <Pagination page={installationPage} hasMore={installations.data?.hasMore} onChange={value => { setInstallationPage(value); setInstallation(""); setRepoPage(1); chooseRepository(""); }} />
      {installations.data && !installations.data.items.length && <p className={css.note}>{t("Install the V-House GitHub App on your repositories using the link above, then refresh.")}</p>}
      <DeploymentSelect variant="field" name="repository" required disabled={!installation || !repos.data} label={t("GitHub repository")} value={repository} onChange={chooseRepository} options={[["", t("Choose a repository")], ...(repos.data?.items ?? []).map(repo => [repo.fullName, repo.fullName] as const)]} />
      <Pagination page={repoPage} hasMore={repos.data?.hasMore} onChange={value => { setRepoPage(value); chooseRepository(""); }} />
      <DeploymentSelect variant="field" name="branch" required disabled={!repository || !branches.data} label={t("Branch")} value={branch} onChange={value => { setBranch(value); setInspection(undefined); }} options={[["", t("Choose a branch")], ...[...new Set([branch, ...(branches.data?.items ?? [])].filter(Boolean))].map(value => [value, value] as const)]} />
      <Pagination page={branchPage} hasMore={branches.data?.hasMore} onChange={setBranchPage} />
      <button className="button" type="button" disabled={!repository || !branch || inspecting} onClick={() => void inspect()}>{t(inspecting ? "Checking project…" : "Detect project settings")}</button>
      {inspection && <div className={css.inspection} role="status"><strong>{t(inspection.fullStackDetected ? "Application components found" : "A little more information is needed")}</strong><p>{t("We read project manifests only. Review database access and required secrets before deploying.")}</p>{inspection.components.map((component,index) => <button className="button" type="button" key={index} onClick={() => useComponent(component)}>{t("Use settings")}: <bdi>{component.framework} · {component.rootDirectory}</bdi></button>)}</div>}
      <DeploymentSelect variant="field" label={t("What does this service run?")} value={serviceRole} onChange={setServiceRole} options={[["fullstack",t("Full application (website and backend)")],["web",t("Website only — pair with an API")],["api",t("Backend API — pair with a website")]]} />
      {provider === "railway" ? <>
        <DeploymentSelect variant="field" required name="destination" label={t("Railway project")} value={destination} onChange={value => { setDestination(value); setEnvironment(""); }} options={[["", t("Choose a project")], ["new", t("Create a new Railway project")], ...(destinations.data?.projects ?? []).map(project => [project.id, project.name] as const)]} />
        {selectedProject && <DeploymentSelect variant="field" required name="environment" label={t("Environment")} value={environment} onChange={setEnvironment} options={[["", t("Choose an environment")], ...selectedProject.environments.map(item => [item.id, item.name] as const)]} />}
        <p className={css.note}>{t("Authorize the Railway GitHub App for this repository too. Free services can sleep and stop when monthly credits run out.")}</p>
      </> : <>
        <DeploymentSelect variant="field" required name="destination" label={t("Cloudflare account")} value={destination} onChange={value => { setDestination(value); setBuildToken(""); }} options={[["", t("Choose an account")], ...(destinations.data?.accounts ?? []).map(item => [item.id, item.name] as const)]} />
        <Pagination page={accountPage} hasMore={destinations.data?.hasMore} onChange={value => { setAccountPage(value); setDestination(""); setBuildToken(""); }} />
        <label>{t("New Worker name")}<input name="workerName" aria-label={t("New Worker name")} aria-describedby="deployment-worker-help" dir="ltr" required pattern="[a-z0-9][a-z0-9-]{0,61}" maxLength={62} placeholder="my-project" /><small id="deployment-worker-help">{t("Choose an unused name. Your repository must be configured for Cloudflare Workers.")}</small></label>
        <DeploymentSelect variant="field" required name="buildToken" disabled={!destination || !tokens.data?.tokens.length} label={t("Cloudflare build token")} value={buildToken} onChange={setBuildToken} options={[["", t("Choose a build token")], ...(tokens.data?.tokens ?? []).map(item => [item.id, item.name] as const)]} />
        {destination && tokens.data && !tokens.data.tokens.length && <div role="status"><p className={css.note}>{t("No Cloudflare build tokens found in this account. Create one in the Worker's Settings > Builds > API token, then refresh this form.")}</p><button className="button" type="button" onClick={() => setAttempt(v => v + 1)}>{t("Refresh build tokens")}</button></div>}
        <p className={css.note}>{t("First authorize the Cloudflare GitHub App and create a build token in Cloudflare. Then refresh this form. Workers supports compatible projects; Docker containers require a paid plan.")} <a href="https://developers.cloudflare.com/workers/ci-cd/builds/" target="_blank" rel="noreferrer">{t("Setup guide")}</a></p>
      </>}
      <details className={css.advanced}><summary>{t("Build settings and environment variables")}</summary>
        <label>{t("Root directory")}<input name="rootDirectory" value={rootDirectory} onChange={e=>setRootDirectory(e.target.value)} dir="ltr" maxLength={200} /></label>
        <label>{t("Build command")}<input name="buildCommand" value={buildCommand} onChange={e=>setBuildCommand(e.target.value)} dir="ltr" placeholder={provider === "cloudflare" ? "npm run build" : t("Detect automatically")} maxLength={1000} /></label>
        {provider === "railway" && <label>{t("Start command")}<input name="startCommand" value={startCommand} onChange={e=>setStartCommand(e.target.value)} dir="ltr" placeholder={t("Detect automatically")} maxLength={1000} /></label>}
        {provider === "railway" && <label>{t("Health check path")}<input name="healthcheckPath" dir="ltr" placeholder="/api/health" maxLength={200} pattern="/[A-Za-z0-9_./-]*" /><small>{t("Railway checks this path before marking a deployment ready. Leave empty to use its default readiness behavior.")}</small></label>}
        <label>{t("Environment variables")}<textarea name="variables" aria-label={t("Environment variables")} aria-describedby="deployment-variables-help" dir="ltr" rows={5} autoComplete="off" spellCheck={false} placeholder="NAME=value" /><small id="deployment-variables-help">{t(provider === "cloudflare" ? "These are secret build variables. Configure runtime bindings and secrets in Cloudflare." : "Values are encrypted and never returned to this form. Use one NAME=value per line.")}</small></label>
      </details>
      <button className="button primary" type="submit" disabled={saving || !projectId || !repository || !branch || !destination || (provider === "railway" && destination !== "new" && !environment) || (provider === "cloudflare" && !buildToken)}>{t(saving ? "Saving…" : "Add service")}</button>
      <p className={css.note}>{t("Add separate services for a frontend and API when your project needs both. Manage databases in your hosting account and supply their connection settings.")}</p>
    </>}
  </form>;
}

function Pagination({ page, hasMore, onChange }: { page: number; hasMore?: boolean; onChange: (page: number) => void }) {
  const t = useTranslator();
  if (page === 1 && !hasMore) return null;
  return <div className={css.pagination}><button type="button" className="button" disabled={page === 1} onClick={() => onChange(page - 1)}>{t("Previous")}</button><span>{page}</span><button type="button" className="button" disabled={!hasMore || page >= 100} onClick={() => onChange(page + 1)}>{t("Next")}</button></div>;
}
function BuildLogs({ runId }: { runId: string }) {
  const t = useTranslator();
  const [attempt, setAttempt] = useState(0);
  const { data, error } = useResource<{ lines: string[] }>(`/deployments/runs/${runId}/logs`, attempt);
  return <div className={css.logs}>{error ? <LoadError onRetry={() => setAttempt(v => v + 1)}>{t(errorMessage(error))}</LoadError> : !data ? <LoadingIndicator label={t("Loading logs…")} /> : <>
    <button className="button" type="button" onClick={() => setAttempt(v => v + 1)}>{t("Refresh logs")}</button>
    <pre dir="ltr" tabIndex={0} aria-label={t("Build logs")}>{data.lines.join("\n") || t("No logs available yet.")}</pre>
  </>}</div>;
}

function DeploymentSelect(props: ComponentProps<typeof FilterSelect>) {
  return <label><span>{props.label}</span><FilterSelect {...props} variant="field" /></label>;
}

function DeploymentWelcome({projectName,repositoryUrl,projectId,loading}:{projectName:string;repositoryUrl:string;projectId:string;loading:boolean}) {
 const t=useTranslator(); const [copied,setCopied]=useState(false); const [copyError,setCopyError]=useState(false);
 const [route,setRoute]=useState<DeploymentRoute>('preview');
 const mcpEndpoint = useMcpEndpoint();
 const prompt=mcpEndpoint && !loading ? `${agentSetupPrompt('deployment',mcpEndpoint,t,route)}${projectName ? `\n${t('Project explicitly selected for this request: {name}', { name: projectName })} (projectId: ${projectId})` : ''}${repositoryUrl ? `\n${t('Repository: {url}', { url: repositoryUrl })}` : ''}` : '';
 return <section className={css.welcome} aria-labelledby="deployment-guide">
 <div>
   {projectName && <span className={css.eyebrow}>{t("Selected project")} · <bdi>{projectName}</bdi></span>}
   <h2 id="deployment-guide">{t("Choose how to deploy")}</h2>

   <fieldset className={css.routes} aria-labelledby="deployment-guide">

     {([
       ['preview', 'Free Cloudflare preview', ['Local files', 'No Cloudflare login', '60 min to claim']],
       ['github', 'From GitHub', ['Choose a branch', 'Private repos with access', 'Cloudflare preview']],
       ['railway', 'Deploy to Railway', ['Backend & database', 'Multiple services', 'Free quota required']]
     ] as const).map(([value,label,features]) => <label key={value}>
       <input type="radio" name="deployment-route" checked={route===value} onChange={()=>{setRoute(value);setCopied(false);setCopyError(false);}} />
       {value==='github'? <Github size={20} aria-hidden/> : value==='railway'? <Terminal size={20} aria-hidden/> : <Cloud size={20} aria-hidden/>}
       <strong>{t(label)}</strong>
       <span className={css.routeTags}>
         {features.map(feature => <span key={feature}>{t(feature)}</span>)}
       </span>
     </label>)}
   </fieldset>
 </div>
 <aside className={css.mcpCard}>
 <h3>{t('Send to your assistant')}</h3>
 <p>{t("Paste the request into the AI chat where you built your app. Allow V-House access if prompted.")}</p>
 <div className={css.actions}><button className="button primary" type="button" disabled={!prompt} onClick={async()=>{try{await navigator.clipboard.writeText(prompt);setCopied(true);setCopyError(false);}catch{setCopyError(true);}}}>{copied?<Check size={17} aria-hidden/>:<Copy size={17} aria-hidden/>}{t(copied?'Deployment request copied':'Copy deployment request')}</button><Link className="button" href="/mcp?task=deployment">{t('Connect my assistant')}</Link></div>
 <span role="status">{copied?t('Paste this request into your connected assistant.'):copyError?t('Copy is unavailable. Select and copy the text instead.'):''}</span>
 {copyError && <textarea dir="auto" readOnly value={prompt} aria-label={t('Deployment request')} rows={6}/>}

 {route === 'railway' ? <>
   <p>{t('Your assistant checks free usage, sets up the services and tests the public URL. If free usage is unavailable, it stops before any charge.')}</p>
   <p>{t('If prompted, connect GitHub and Railway below and grant Railway access to this repository. Enter secrets only in the hosting dashboard.')}</p>
 </> : <>
   {route === 'github' && <p>{t('Include the repository link if it is not already open. For private code, grant access only to that repository.')}</p>}
   <div className={css.guide}>
     <Globe2 size={18} aria-hidden/><span>{t("The public preview appears on your project page.")}</span>
     <LockKeyhole size={18} aria-hidden/><span>{t("Keep the ownership link private. Anyone with it can claim your app.")}</span>
     <Clock3 size={18} aria-hidden/><span>{t("Finish the claim in your own Cloudflare account within 60 minutes of creation. If it expires, ask for a new preview.")}</span>
   </div>
 </>}
 </aside></section>;
}

function ApplicationLaunch({projectId,targets}:{projectId:string;targets:Target[]}) {
 const t=useTranslator();const [selection,setSelection]=useState<Record<string,boolean>>({});const [busy,setBusy]=useState(false);const [error,setError]=useState('');const reviewKey=useRef<string>('');
 const selected=targets.filter(target=>selection[target.id] ?? (target.runs.length===0 || target.runs.some(run=>run.status==='succeeded')));
 async function review(){setBusy(true);setError('');try{reviewKey.current ||= crypto.randomUUID();const result=await api<{reviewUrl:string}>('/deployments/review',{method:'POST',body:JSON.stringify({projectId,targetIds:selected.map(t=>t.id),requestKey:reviewKey.current})});window.location.assign(result.reviewUrl);}catch(e){setError(errorMessage(e));}finally{setBusy(false);}}
 return <section className={css.application} aria-labelledby="application-launch"><div className={css.sectionHeading}><span className={css.step}><Rocket size={18} aria-hidden /></span><div><h2 id="application-launch">{t('Deploy the complete application')}</h2><p>{t('Select the website and API together, or a single service that runs both. Database credentials must already be configured.')}</p></div></div>
 {targets.length ? <><div className={css.serviceChoices}>{targets.map(target=><label key={target.id}><input type="checkbox" checked={selected.includes(target)} onChange={e=>{setSelection(current=>({...current,[target.id]:e.target.checked}));reviewKey.current='';}} disabled={busy}/><span><strong>{target.name}</strong><small>{providerName[target.provider]} · {t(target.serviceRole==='web'?'Website':target.serviceRole==='api'?'Backend API':'Full application')}</small></span><span className={css.badge} data-status={target.runs[0]?.status}>{t(statusNames[target.runs[0]?.status]??'Ready to configure')}</span></label>)}</div><button type="button" className="button primary" disabled={busy||!selected.length||selected.some(t=>t.activeRunId)||selected.length>5} onClick={()=>void review()}>{t(busy?'Preparing review…':'Review application deployment')}</button></> : <p className={css.note}>{t('Add your application services below, or ask your connected assistant to set them up.')}</p>}
 {error&&<Status error>{t(error)}</Status>}<p className={css.note}>{t('Hosting uses your own account. Free plans have limits; deployment may consume credits.')}</p></section>;
}

function DeploymentHistory({runs,locale,logRun,onToggleLogs}:{runs:Run[];locale:string;logRun:string;onToggleLogs:(id:string)=>void}) {
 const t=useTranslator();
 function row(run:Run){return <li key={run.id}><div className={css.runLine}><span className={css.badge} data-status={run.status}>{t(statusNames[run.status]??"Needs attention")}</span><time dateTime={run.createdAt}>{new Intl.DateTimeFormat(locale,{dateStyle:"short",timeStyle:"short"}).format(new Date(run.createdAt))}</time></div>
 {run.errorCode&&<p className={css.runError}>{t(failureName(run.errorCode)||"Check the hosting dashboard and logs before deploying again.")}</p>}
 <div className={css.runActions}>{run.status==="succeeded"&&run.url&&<a href={run.url} target="_blank" rel="noreferrer">{t("Open application")}<ArrowUpRight aria-hidden size={14}/></a>}<button type="button" className="button" onClick={()=>onToggleLogs(run.id)} aria-expanded={logRun===run.id}><Terminal aria-hidden size={14}/>{t("Build logs")}</button></div>
 {logRun===run.id&&<BuildLogs runId={run.id}/>}</li>;}
 return <><ol className={css.history}>{runs.slice(0,1).map(row)}</ol>{runs.length>1&&<details className={css.pastRuns}><summary>{t("Previous deployments")}: {runs.length-1}</summary><ol className={css.history}>{runs.slice(1).map(row)}</ol></details>}</>;
}
