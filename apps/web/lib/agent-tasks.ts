import type { Translate } from './locale';

export const agentTasks = {
  my_projects: { title: 'Review my projects', prompt: 'Read only my own vhouse projects and help me review or improve their details. Prepare any changes for my approval.' },
  project: { title: 'List a project', prompt: 'Use the vhouse MCP server to prepare a listing for my project. Ask me for any missing project details and create a draft. If I have not provided any images, generate one cover based on the project and attach it to the draft via MCP. Share the review link and wait for my approval on vhouse.' },
  project_update: { title: 'Edit a project', prompt: 'Read my projects on vhouse and prepare the changes I describe. Give me the review link; do not apply changes directly.' },
  project_delete: { title: 'Delete a project', prompt: 'Read my projects on vhouse. If I explicitly ask to delete one, prepare that deletion and give me the review link. Never delete without my confirmation.' },
  profile: { title: 'Update your profile', prompt: 'Read my vhouse profile and help me update my name, bio, skills and collaboration interests. Prepare the changes for my review.' },
} as const;
export type AgentTask = keyof typeof agentTasks;

export function agentSetupPrompt(task: AgentTask, setupUrl: string, t: Translate) {
  return [
    t('If vhouse is not connected, help me add the MCP server using {url} and let me authorize it in my browser. Then continue with this request.', { url: setupUrl }),
    t(agentTasks[task].prompt),
    ...(task === 'project' || task === 'project_update' ? [
      t('Include any project screenshots or cover I provide. Use attach_project_draft_images to add files to an existing draft. If you cannot attach them, tell me I can add images in the draft review.'),
      t('Include the AI tools confirmed for this project. For a new project, report the exact model preparing this draft if it is known.'),
    ] : []),
  ].join('\n\n');
}

export function agentTaskForPath(path:string): AgentTask | undefined {
  if(path==='/submit')return 'project';
  if(path==='/projects')return 'project';
  if(path==='/dashboard')return 'my_projects';
  if(path==='/profile/edit'||path==='/profile')return 'profile';
}
