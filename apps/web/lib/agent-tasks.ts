export const agentTasks = {
  my_projects: { title: 'Review my projects', prompt: 'Read only my own vhouse projects and help me review or improve their details. Prepare any changes for my approval.' },
  project: { title: 'List a project', prompt: 'Use the vhouse MCP server to prepare a listing for my project. Ask me for missing details, create it as a draft, and share the review link. Do not publish it; I will approve it on vhouse.' },
  project_update: { title: 'Edit a project', prompt: 'Read my projects on vhouse and prepare the changes I describe. Give me the review link; do not apply changes directly.' },
  project_delete: { title: 'Delete a project', prompt: 'Read my projects on vhouse. If I explicitly ask to delete one, prepare that deletion and give me the review link. Never delete without my confirmation.' },
  profile: { title: 'Update your profile', prompt: 'Read my vhouse profile and help me update my name, bio, skills and collaboration interests. Prepare the changes for my review.' },
} as const;
export type AgentTask = keyof typeof agentTasks;

export function agentTaskForPath(path:string): AgentTask | undefined {
  if(path==='/submit')return 'project';
  if(path==='/projects')return 'project';
  if(path==='/dashboard')return 'my_projects';
  if(path==='/profile/edit'||path==='/profile')return 'profile';
}
