# 球星卡价格记录

电脑和手机都能用的球星卡成交价记录工具（PWA）。功能对应原来的 Claude 表格：

- **录入**：选球员、卡种，填编号、价格、日期（可简写，如 `1128`、`11.28`），自动记住上一条的球员、卡种、货币、平台
- **看板**：笔数、中位数、均价、最高最低（人民币 / 欧元 / 美元）、近 90 天中位数、稳定度，按编号查最新成交
- **走势**：每笔成交散点 + 月中位数折线
- **对比**：球员 × 卡种中位数矩阵、柱状图，自动算编号比值、签字溢价、TC÷TCU
- **卡种**：管理卡种和备注
- **设置**：登录、汇率（可联网更新）、导入 / 导出 CSV

开发计划见 [PLAN.md](PLAN.md)。

---

## 一、先在电脑上试用（本地模式，不需要任何账号）

需要装 [Node.js](https://nodejs.org)（20 或更新）。

```bash
npm install
npm run dev
```

打开终端里显示的网址（一般是 http://localhost:5173）。没配置 Supabase 时是「本地模式」，数据只存在这个浏览器里。到「设置 → 导入」选 `seed/sheet-data-2026-12-16.csv`，就能看到你表格里的 407 条记录。

运行测试：`npm test`

---

## 二、上线（电脑、手机同步）

全程免费，大约 20 分钟。下面带 ★ 的步骤需要你自己在网页上操作。

### 1. ★ 把代码放到 GitHub

1. 注册 / 登录 https://github.com ，点右上角 **+ → New repository**，名字如 `card-tracker`，选 **Private**，创建。
2. 在本文件夹里运行（把地址换成你的仓库）：
   ```bash
   git remote add origin https://github.com/你的用户名/card-tracker.git
   git push -u origin main
   ```

### 2. ★ 建 Supabase 数据库

1. 注册 https://supabase.com ，点 **New project**。区域（Region）现在可以选 **Frankfurt（eu-central）**；以后主要在国内用，可以考虑新建在新加坡或东京并迁移数据。数据库密码自己记好。
2. 项目建好后，左侧 **SQL Editor → New query**，把 `supabase/schema.sql` 全部内容粘进去，点 **Run**。看到 *Success* 即可。
   - 已经建过表的项目升级：v1.2 新增球员分档，需要再运行一次：`alter table public.settings add column if not exists player_tiers jsonb not null default '{}'::jsonb;`（不运行也能用，分档只存在当前设备上）。
3. 左侧 **Authentication → Sign In / Providers**：确认 Email 是开启的。只有你自己用的话，可以关掉 **Confirm email**，注册后不用点确认邮件。
4. 左侧 **Project Settings → API**（或 **Data API**），复制两样东西：
   - **Project URL**（形如 `https://xxxx.supabase.co`）
   - **anon public** key（一长串）

> anon key 本来就是设计给网页公开用的；数据安全靠 `schema.sql` 里的行级权限，每个账号只能读写自己的记录。不要把 **service_role** key 放进网页。

### 3. ★ 用 Vercel 部署网页

1. 用 GitHub 账号登录 https://vercel.com ，点 **Add New → Project**，选刚才的 `card-tracker` 仓库，**Import**。
2. Framework 会自动识别为 **Vite**，不用改。展开 **Environment Variables**，添加：
   | Name | Value |
   |---|---|
   | `VITE_SUPABASE_URL` | 第 2 步的 Project URL |
   | `VITE_SUPABASE_ANON_KEY` | 第 2 步的 anon public key |
3. 点 **Deploy**，一两分钟后得到网址，如 `https://card-tracker-xxx.vercel.app`。
4. 回到 Supabase：**Authentication → URL Configuration**，把 **Site URL** 改成这个网址（确认邮件里的链接会跳到这里）。

### 4. 第一次使用

1. 打开网址 → **注册**（邮箱 + 密码）→ 登录。
2. **设置 → 导入**，选 `seed/sheet-data-2026-12-16.csv`，点「导入 407 条」。
3. 以后在任何设备用同一个账号登录，看到的都是同一份数据。

### 5. 装到手机主屏幕

- **iPhone**：用 Safari 打开网址 → 底部「分享」→「添加到主屏幕」
- **安卓**：用 Chrome 打开 → 菜单 →「安装应用」或「添加到主屏幕」

---

## 以后改代码

改完推到 GitHub，Vercel 会自动重新部署：

```bash
git add -A && git commit -m "说明" && git push
```

## 注意

- **Supabase 免费版**：项目连续一周没有访问会自动暂停，数据不丢，在 Supabase 后台点 **Restore** 即可恢复。
- **汇率**：美元、欧元记录按「设置」里的当前汇率折算人民币（和原表格一样）。
- **备份**：设置页可导出 CSV，建议每月导出一次。
- **迁移**：数据库是标准 PostgreSQL，可用 `pg_dump` 或导出 CSV 迁到其他云。

## 项目结构

```
supabase/schema.sql   数据库表结构 + 行级权限
seed/                 原表格数据（可直接导入）
src/lib/              日期解析、统计与比值、CSV、数据存储（本地 / Supabase）
src/pages/            录入、看板、走势、对比、卡种、设置、登录
```
