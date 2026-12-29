import { lazy, type ComponentType, type ReactNode } from "react";
import type { ResourceProps } from "@refinedev/core";
import {
  AppstoreOutlined,
  ApiOutlined,
  BgColorsOutlined,
  BulbOutlined,
  ClusterOutlined,
  CommentOutlined,
  CrownOutlined,
  DatabaseOutlined,
  FlagOutlined,
  TrophyOutlined,
  MailOutlined,
  MessageOutlined,
  NotificationOutlined,
  ReadOutlined,
  RobotOutlined,
  SafetyOutlined,
  TeamOutlined,
  ToolOutlined,
  UserOutlined,
  WalletOutlined,
} from "@ant-design/icons";
import { S } from "./i18n/fa";

const lazyNamed = <T extends Record<K, ComponentType<any>>, K extends string>(
  loader: () => Promise<T>,
  exportName: K,
) =>
  lazy(async () => ({
    default: (await loader())[exportName],
  }));

const ArticlesPage = lazyNamed(() => import("./pages/articles"), "ArticlesPage");
const ProjectsPage = lazyNamed(() => import("./pages/projects"), "ProjectsPage");
const SetupsPage = lazyNamed(() => import("./pages/setups"), "SetupsPage");
const ToolsPage = lazyNamed(() => import("./pages/tools"), "ToolsPage");
const UsersPage = lazyNamed(() => import("./pages/users"), "UsersPage");
const RbacPage = lazyNamed(() => import("./pages/rbac"), "RbacPage");
const PostsPage = lazyNamed(() => import("./pages/posts"), "PostsPage");
const RepliesPage = lazyNamed(() => import("./pages/replies"), "RepliesPage");
const GroupsPage = lazyNamed(() => import("./pages/groups"), "GroupsPage");
const ReportsPage = lazyNamed(() => import("./pages/reports"), "ReportsPage");
const CupPage = lazyNamed(() => import("./pages/cup"), "CupPage");
const NewsletterPage = lazyNamed(() => import("./pages/newsletter"), "NewsletterPage");
const AdvertisingPage = lazyNamed(() => import("./pages/advertising"), "AdvertisingPage");
const SubscriptionsPage = lazyNamed(() => import("./pages/subscriptions"), "SubscriptionsPage");
const AgentsPage = lazyNamed(() => import("./pages/agents"), "AgentsPage");
const AppearancePage = lazyNamed(() => import("./pages/appearance"), "AppearancePage");
const IntegrationsPage = lazyNamed(() => import("./pages/integrations"), "IntegrationsPage");

export type AdminDomain = "content" | "community" | "growth" | "platform";

export const DOMAIN_PRESENTATION: Record<
  AdminDomain,
  { label: string; description: string; icon: ReactNode }
> = {
  content: {
    label: S.nav.groupContent,
    description: S.nav.groupContentHint,
    icon: <DatabaseOutlined />,
  },
  community: {
    label: S.nav.groupCommunity,
    description: S.nav.groupCommunityHint,
    icon: <TeamOutlined />,
  },
  growth: {
    label: S.nav.groupGrowth,
    description: S.nav.groupGrowthHint,
    icon: <WalletOutlined />,
  },
  platform: {
    label: S.nav.groupPlatform,
    description: S.nav.groupPlatformHint,
    icon: <ToolOutlined />,
  },
};

export interface ResourceEntry {
  name: string;
  path: string;
  label: string;
  icon: ReactNode;
  domain: AdminDomain;
  element: ReactNode;
}

export const RESOURCE_ENTRIES: ResourceEntry[] = [
  {
    name: "articles",
    path: "/articles",
    label: S.nav.articles,
    icon: <ReadOutlined />,
    domain: "content",
    element: <ArticlesPage />,
  },
  {
    name: "projects",
    path: "/projects",
    label: S.nav.projects,
    icon: <AppstoreOutlined />,
    domain: "content",
    element: <ProjectsPage />,
  },
  {
    name: "setups",
    path: "/setups",
    label: S.nav.setups,
    icon: <BulbOutlined />,
    domain: "content",
    element: <SetupsPage />,
  },
  {
    name: "tools",
    path: "/tools",
    label: S.nav.tools,
    icon: <ToolOutlined />,
    domain: "content",
    element: <ToolsPage />,
  },
  {
    name: "users",
    path: "/users",
    label: S.nav.users,
    icon: <UserOutlined />,
    domain: "community",
    element: <UsersPage />,
  },
  {
    name: "rbac",
    path: "/rbac",
    label: S.nav.rbac,
    icon: <SafetyOutlined />,
    domain: "community",
    element: <RbacPage />,
  },
  {
    name: "posts",
    path: "/posts",
    label: S.nav.posts,
    icon: <MessageOutlined />,
    domain: "community",
    element: <PostsPage />,
  },
  {
    name: "replies",
    path: "/replies",
    label: S.nav.replies,
    icon: <CommentOutlined />,
    domain: "community",
    element: <RepliesPage />,
  },
  {
    name: "groups",
    path: "/groups",
    label: S.nav.groups,
    icon: <ClusterOutlined />,
    domain: "community",
    element: <GroupsPage />,
  },
  {
    name: "reports",
    path: "/reports",
    label: S.nav.reports,
    icon: <FlagOutlined />,
    domain: "community",
    element: <ReportsPage />,
  },
  {
    name: "cup",
    path: "/cup",
    label: S.nav.cup,
    icon: <TrophyOutlined />,
    domain: "community",
    element: <CupPage />,
  },
  {
    name: "newsletter",
    path: "/newsletter",
    label: S.nav.newsletter,
    icon: <MailOutlined />,
    domain: "growth",
    element: <NewsletterPage />,
  },
  {
    name: "advertising",
    path: "/advertising",
    label: S.nav.advertising,
    icon: <NotificationOutlined />,
    domain: "growth",
    element: <AdvertisingPage />,
  },
  {
    name: "subscriptions",
    path: "/subscriptions",
    label: S.nav.subscriptions,
    icon: <CrownOutlined />,
    domain: "growth",
    element: <SubscriptionsPage />,
  },
  {
    name: "agents",
    path: "/agents",
    label: S.nav.agents,
    icon: <RobotOutlined />,
    domain: "platform",
    element: <AgentsPage />,
  },
  {
    name: "appearance",
    path: "/appearance",
    label: S.nav.appearance,
    icon: <BgColorsOutlined />,
    domain: "platform",
    element: <AppearancePage />,
  },
  {
    name: "integrations",
    path: "/integrations",
    label: S.nav.integrations,
    icon: <ApiOutlined />,
    domain: "platform",
    element: <IntegrationsPage />,
  },
];

export const resources: ResourceProps[] = [
  { name: "dashboard", list: "/" },
  ...RESOURCE_ENTRIES.map((entry) => ({
    name: entry.name,
    list: entry.path,
    meta: { label: entry.label, icon: entry.icon, domain: entry.domain },
  })),
];
