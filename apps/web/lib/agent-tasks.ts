export const agentTasks = {
  discover: { title: 'Discover together', prompt: 'Help me discover projects, makers and articles on vhouse that match my interests. Ask what I am looking for and summarize the results in my language.' },
  saved: { title: 'Organize saved posts', prompt: 'Read my saved posts on vhouse and help me organize what to read next. Prepare bookmark changes for my review.' },
  follow: { title: 'Find makers to follow', prompt: 'Help me find vhouse makers who share my interests. Prepare any follow changes for my review.' },
  notifications: { title: 'Catch up on notifications', prompt: 'Summarize my vhouse notifications. Ask for private-content permission if needed, and prepare any replies for my review.' },
  project: { title: 'List a project', prompt: 'Prepare a project listing for my work on vhouse. Ask for missing details and give me the review link before publishing.' },
  project_update: { title: 'Edit a project', prompt: 'Read my projects on vhouse and prepare the changes I describe. Give me the review link; do not publish directly.' },
  post: { title: 'Start a discussion', prompt: 'Help me write a discussion or help request on vhouse. Prepare a draft and give me its review link.' },
  reply: { title: 'Write a reply together', prompt: 'Read this discussion on vhouse and help me prepare a reply. Give me the review link before posting.' },
  update: { title: 'Share a build update', prompt: 'Read my projects on vhouse and help me prepare a build update. Ask what changed and give me the review link.' },
  profile: { title: 'Update your profile', prompt: 'Read my vhouse profile and help me update my bio, skills and collaboration interests. Prepare the changes for my review.' },
  group: { title: 'Build your community', prompt: 'Help me find or create a group on vhouse. Prepare any membership or posting changes for my review.' },
  article: { title: 'Write a blog post', prompt: 'Help me prepare a blog post, story or guide for vhouse. Preserve my language and give me the review link. Publishing articles requires editor access.' },
  setup: { title: 'Share a setup', prompt: 'Help me document my tools and workflow as a vhouse setup. Prepare a draft and give me the review link.' },
  message: { title: 'Prepare a message', prompt: 'Help me prepare a message to another vhouse maker. Ask who should receive it and give me the review link before sending.' },
} as const;
export type AgentTask = keyof typeof agentTasks;

export function agentTaskForPath(path:string): AgentTask | undefined {
  if(path==='/submit')return 'project';
  if(path.startsWith('/projects/'))return 'discover';
  if(path==='/projects'||path==='/makers'||path==='/feed'||path==='/following')return 'discover';
  if(path.startsWith('/makers/'))return 'follow';
  if(path==='/saved')return 'saved';
  if(path==='/notifications')return 'notifications';
  if(path==='/dashboard')return 'project_update';
  if(path.startsWith('/community/posts/'))return 'reply';
  if(path.startsWith('/community'))return 'post';
  if(path==='/profile/edit'||path==='/profile')return 'profile';
  if(path.startsWith('/groups')||path==='/peer-groups')return 'group';
  if(path.startsWith('/blog')||path.startsWith('/stories')||path==='/editor')return 'article';
  if(path.startsWith('/setups'))return 'setup';
  if(path==='/messages')return 'message';
  if(path==='/build-board')return 'update';
}
