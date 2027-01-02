import { ApiClient } from './api.js';
import { CliError } from './errors.js';
import { color, step } from './output.js';
import {
  apiUrlFor,
  loadProject,
  requireTarget,
  type LoadedProject,
  type ProjectTarget
} from './project.js';

/**
 * What every command that touches an artifact needs: the project file, where it
 * points, and a client already pointed there.
 *
 * `artifactPath` is built once here because every endpoint under it is nested
 * the same way, and a command assembling that string itself is a command that
 * can assemble it slightly differently.
 */
export interface CommandContext {
  project: LoadedProject;
  target: ProjectTarget;
  api: ApiClient;
  projectPath: string;
  artifactPath: string;
}

interface OrganizationRow {
  id: string;
  name: string;
  projects?: Array<{ id: string; name: string }>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Another project of the linked organization, by name or id: what `--project`
 * and GANJU_PROJECT name, so a deploy can be tried on a test project without
 * relinking `ganju.json`.
 */
export const pickProject = (
  organizations: OrganizationRow[],
  linked: ProjectTarget,
  needle: string
): ProjectTarget => {
  const organization = organizations.find(
    row => row.id === linked.organizationId
  );
  const projects = organization?.projects ?? [];
  const matches = projects.filter(
    row => row.id === needle || row.name.toLowerCase() === needle.toLowerCase()
  );
  if (matches.length > 1) {
    throw new CliError(`Several projects are named "${needle}"`, {
      hint: `Use the id:\n  ${matches.map(row => row.id).join('\n  ')}`
    });
  }
  if (!matches.length) {
    throw new CliError(
      `No project named "${needle}" in ${organization?.name ?? 'the linked organization'}`,
      {
        hint: projects.length
          ? `Available: ${projects.map(row => row.name).join(', ')}`
          : 'Run `ganju link` to see the projects you can reach.'
      }
    );
  }
  return {
    organizationId: linked.organizationId,
    projectId: matches[0].id,
    artifact: matches[0].name
  };
};

/**
 * What `--project` and GANJU_PROJECT ask for. An empty one is refused: it is
 * what a missing variable expands to, in a shell or a pipeline, and ignoring it
 * would run the command on the linked project, the one it was meant to spare.
 */
export const otherProject = (
  flag: string | undefined,
  env: string | undefined
): string | undefined => {
  if (flag !== undefined && !flag.trim()) {
    throw new CliError('--project needs the name or id of a project', {
      hint: 'ganju deploy --project "Support bot (test)"'
    });
  }
  if (flag === undefined && env !== undefined && !env.trim()) {
    throw new CliError('GANJU_PROJECT is set but empty', {
      hint: 'Give it the name or id of a project, or unset it to use the linked one.'
    });
  }
  return flag?.trim() || env?.trim() || undefined;
};

let other: string | undefined;
let resolved: Promise<ProjectTarget> | undefined;
let notLinked: string | undefined;

/**
 * ` --project <id>` when this command ran on another project than the linked
 * one, else nothing. For the commands we print as a next step: copied without
 * it, they would act on the linked project.
 */
export const onProject = (): string =>
  notLinked ? ` --project ${notLinked}` : '';

/** Run this process's commands on another project than the linked one. */
export const useProject = (value?: string): void => {
  other = value;
  resolved = undefined;
  notLinked = undefined;
};

const resolveOther = async (
  api: ApiClient,
  linked: ProjectTarget,
  needle: string
): Promise<ProjectTarget> => {
  if (needle === linked.projectId) return linked;
  // An id needs no lookup, which a token scoped to one project couldn't do.
  const target = UUID.test(needle)
    ? { organizationId: linked.organizationId, projectId: needle }
    : pickProject(
        (await api.request<OrganizationRow[]>('/organization')) ?? [],
        linked,
        needle
      );
  if (target.projectId !== linked.projectId) {
    notLinked = target.projectId;
    step(
      `on project ${color.bold(describeTarget(target))}, not the one ganju.json is linked to`
    );
  }
  return target;
};

export const commandContext = async (): Promise<CommandContext> => {
  const project = await loadProject();
  const linked = requireTarget(project);
  const api = new ApiClient(apiUrlFor(project));
  const target = other
    ? await (resolved ??= resolveOther(api, linked, other))
    : linked;
  const projectPath = `/organization/${target.organizationId}/project/${target.projectId}`;
  return {
    project,
    target,
    api,
    projectPath,
    artifactPath: `${projectPath}/artifact`
  };
};

/** The artifact's name for a status line — its slug when we know it, its id otherwise. */
export const describeTarget = (target: ProjectTarget): string =>
  target.artifact ?? target.projectId;
