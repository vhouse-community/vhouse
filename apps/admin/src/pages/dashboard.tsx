import { useApiUrl, useCustom, useGetIdentity } from "@refinedev/core";
import { Alert, Button, Card, Col, List, Row, Space, Spin, Table, Tag, Typography } from "antd";
import {
  AppstoreOutlined,
  CrownOutlined,
  FlagOutlined,
  TrophyOutlined,
  MailOutlined,
  MessageOutlined,
  ReadOutlined,
  ReloadOutlined,
  RobotOutlined,
  SafetyOutlined,
  TeamOutlined,
} from "@ant-design/icons";
import { Link } from "react-router";
import { AdminPageHeader } from "../components/AdminPageHeader";
import { enumLabel, formatJalali, S } from "../i18n/fa";
import { canAccessResource, type AdminIdentity } from "../lib/adminAccess";

interface OverviewResponse {
  counts: {
    users: number;
    projects: number;
    articles: number;
    articlesPublished: number;
    articlesDraft: number;
    posts: number;
    hiddenPosts: number;
    replies: number;
    setups: number;
    groups: number;
    openReports: number;
    cupEntries: number;
    cupHeld: number;
    activeSubscribers: number;
    newsletterIssues: number;
    pendingAds: number;
    activeSubscriptions: number;
    roles: number;
  };
  roleBreakdown: Array<{
    id: string;
    key: string;
    name: string;
    color: string;
    isSystem: boolean;
    userCount: number;
  }>;
  recent: {
    users: Array<{
      id: string;
      name: string;
      handle: string;
      email: string;
      createdAt: string;
      roles: Array<{ key: string; name: string; color: string }>;
    }>;
    projects: Array<{
      id: string;
      slug: string;
      name: string;
      stage: string;
      category: string;
      createdAt: string;
      maker: { name: string; handle: string };
    }>;
    articles: Array<{
      id: string;
      slug: string;
      title: string;
      kind: string;
      published: boolean;
      featured: boolean;
      updatedAt: string;
    }>;
    reports: Array<{
      id: string;
      postId: string;
      reason: string;
      createdAt: string;
      user: { name: string; handle: string };
    }>;
  };
}

export const DashboardPage = () => {
  const apiUrl = useApiUrl();
  const { data: identity } = useGetIdentity<AdminIdentity>();
  const { data, isLoading, refetch } = useCustom<OverviewResponse>({
    url: `${apiUrl}/admin/overview`,
    method: "get",
  });

  const overview = data?.data;

  const statCards = overview
    ? [
        {
          label: "کاربران و سازندگان",
          value: overview.counts.users,
          hint: `${overview.counts.roles} نقش تعریف‌شده`,
          icon: <TeamOutlined />,
          to: "/users",
        },
        {
          label: "پروژه‌ها",
          value: overview.counts.projects,
          hint: `${overview.counts.setups} ستاپ AI`,
          icon: <AppstoreOutlined />,
          to: "/projects",
        },
        {
          label: "بلاگ و مقالات",
          value: overview.counts.articles,
          hint: `${overview.counts.articlesPublished} منتشرشده · ${overview.counts.articlesDraft} پیش‌نویس`,
          icon: <ReadOutlined />,
          to: "/articles",
        },
        {
          label: "پست‌های جامعه",
          value: overview.counts.posts,
          hint: `${overview.counts.replies} پاسخ · ${overview.counts.hiddenPosts} پنهان`,
          icon: <MessageOutlined />,
          to: "/posts",
        },
        {
          label: "گزارش‌های باز",
          value: overview.counts.openReports,
          hint: `${overview.counts.groups} گروه جامعه`,
          icon: <FlagOutlined />,
          to: "/reports",
        },
        {
          label: "رأی‌های در انتظار جام",
          value: overview.counts.cupHeld,
          hint: `${overview.counts.cupEntries} پروژه در جام وایب‌کد`,
          icon: <TrophyOutlined />,
          to: "/cup",
        },
        {
          label: "خبرنامه و تبلیغات",
          value: overview.counts.activeSubscribers,
          hint: `${overview.counts.pendingAds} درخواست تبلیغ جدید`,
          icon: <MailOutlined />,
          to: "/newsletter",
        },
        {
          label: "اشتراک‌های پلاس فعال",
          value: overview.counts.activeSubscriptions,
          hint: `${overview.counts.newsletterIssues} شماره خبرنامه`,
          icon: <CrownOutlined />,
          to: "/subscriptions",
        },
      ]
    : [];

  return (
    <div className="vh-page">
      <AdminPageHeader
        title={S.nav.dashboard}
        subtitle={`خوش آمدید ${identity?.name ?? ""} — نمای کلی وضعیت پلتفرم وی‌هاوس`}
        extra={
          <Space>
            {canAccessResource("agents", identity) && (
              <Link to="/agents">
                <Button icon={<RobotOutlined />}>وضعیت MCP ادمین</Button>
              </Link>
            )}
            <Button icon={<ReloadOutlined />} onClick={() => void refetch()}>
              {S.common.refresh}
            </Button>
          </Space>
        }
      />

      <Alert
        type={identity?.canUseAdminMcp ? "success" : "info"}
        showIcon
        icon={<SafetyOutlined />}
        message={
          <Space wrap>
            <span>نقش‌های شما:</span>
            {(identity?.roles ?? []).map((r) => (
              <Tag key={r.id} color={r.color || "blue"}>
                {r.name}
              </Tag>
            ))}
            <span>·</span>
            <span>
              {identity?.canUseAdminMcp
                ? "دسترسی MCP به تمام بخش‌های مجاز سایت فعال است."
                : "برای دسترسی ایجنت به بخش‌های ادمین، مجوز mcp.admin را در نقش‌ها فعال کنید."}
            </span>
          </Space>
        }
      />

      {!!overview?.counts.cupHeld && canAccessResource("cup", identity) && (
        <Alert
          type="warning"
          showIcon
          message={`${overview.counts.cupHeld.toLocaleString("fa-IR")} رأی جام منتظر تصمیم توست و هنوز شمرده نشده.`}
          action={<Link to="/cup"><Button size="small">بررسی رأی‌ها</Button></Link>}
        />
      )}

      {isLoading && !overview ? (
        <div style={{ textAlign: "center", padding: 48 }}>
          <Spin size="large" />
        </div>
      ) : (
        <>
          <div className="vh-stat-grid">
            {statCards.map((item) => (
              <Link key={item.label} to={item.to} style={{ textDecoration: "none" }}>
                <div className="vh-stat-card">
                  <div className="vh-stat-card__label">
                    <span>{item.label}</span>
                    {item.icon}
                  </div>
                  <div className="vh-stat-card__value">{item.value}</div>
                  <div className="vh-stat-card__hint">{item.hint}</div>
                </div>
              </Link>
            ))}
          </div>

          <Row gutter={[16, 16]}>
            <Col xs={24} lg={12}>
              <Card
                title="توزیع نقش‌های سیستم"
                extra={
                  canAccessResource("rbac", identity) && (
                    <Link to="/rbac">مدیریت نقش‌ها</Link>
                  )
                }
              >
                <Table
                  size="small"
                  pagination={false}
                  rowKey="id"
                  dataSource={overview?.roleBreakdown ?? []}
                  columns={[
                    {
                      title: "نقش",
                      render: (_, row) => (
                        <Space>
                          <Tag color={row.color || "default"}>{row.name}</Tag>
                          <Typography.Text type="secondary" dir="ltr">
                            {row.key}
                          </Typography.Text>
                        </Space>
                      ),
                    },
                    {
                      title: "نوع",
                      render: (_, row) => (
                        <Tag>{row.isSystem ? S.rbac.systemRole : S.rbac.customRole}</Tag>
                      ),
                    },
                    {
                      title: "تعداد کاربر",
                      dataIndex: "userCount",
                      width: 100,
                    },
                  ]}
                />
              </Card>
            </Col>

            <Col xs={24} lg={12}>
              <Card
                title="آخرین مقالات بلاگ و مجله"
                extra={
                  canAccessResource("articles", identity) && (
                    <Link to="/articles">همه مقالات</Link>
                  )
                }
              >
                <List
                  size="small"
                  dataSource={overview?.recent.articles ?? []}
                  renderItem={(article) => (
                    <List.Item>
                      <List.Item.Meta
                        title={article.title}
                        description={
                          <Space size="small">
                            <Tag>{enumLabel(article.kind)}</Tag>
                            <Tag color={article.published ? "green" : "gold"}>
                              {article.published ? "منتشرشده" : "پیش‌نویس"}
                            </Tag>
                            <span>{formatJalali(article.updatedAt)}</span>
                          </Space>
                        }
                      />
                    </List.Item>
                  )}
                />
              </Card>
            </Col>

            <Col xs={24} lg={12}>
              <Card
                title="آخرین کاربران عضو"
                extra={
                  canAccessResource("users", identity) && (
                    <Link to="/users">مدیریت کاربران</Link>
                  )
                }
              >
                <List
                  size="small"
                  dataSource={overview?.recent.users ?? []}
                  renderItem={(user) => (
                    <List.Item>
                      <List.Item.Meta
                        title={
                          <Space>
                            <strong>{user.name}</strong>
                            <Typography.Text type="secondary" dir="ltr">
                              @{user.handle}
                            </Typography.Text>
                          </Space>
                        }
                        description={
                          <Space wrap size={[4, 4]}>
                            {user.roles.map((r) => (
                              <Tag key={r.key} color={r.color || "default"}>
                                {r.name}
                              </Tag>
                            ))}
                            <span>{formatJalali(user.createdAt)}</span>
                          </Space>
                        }
                      />
                    </List.Item>
                  )}
                />
              </Card>
            </Col>

            <Col xs={24} lg={12}>
              <Card
                title="آخرین پروژه‌ها و گزارش‌ها"
                extra={
                  canAccessResource("projects", identity) && (
                    <Link to="/projects">همه پروژه‌ها</Link>
                  )
                }
              >
                <List
                  size="small"
                  dataSource={overview?.recent.projects ?? []}
                  renderItem={(project) => (
                    <List.Item>
                      <List.Item.Meta
                        title={project.name}
                        description={
                          <Space size="small">
                            <Tag>{enumLabel(project.category)}</Tag>
                            <Tag color="blue">{enumLabel(project.stage)}</Tag>
                            <span>{project.maker.name}</span>
                            <span>{formatJalali(project.createdAt)}</span>
                          </Space>
                        }
                      />
                    </List.Item>
                  )}
                />
              </Card>
            </Col>
          </Row>
        </>
      )}
    </div>
  );
};
