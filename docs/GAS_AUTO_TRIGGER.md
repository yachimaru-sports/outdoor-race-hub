# Google Apps Script（GAS）を使った毎朝7:30の定時自動起動手順

GitHub Actions の `schedule`（タイマー機能）は混雑時に十数時間遅延することがあるため、**Google Apps Script（無料）** から毎朝 7:30 頃に GitHub の手動実行API（`workflow_dispatch`）を呼び出すことで、遅延なしで確実な定時更新を行えます。

※ 万が一 GAS 側が動かなかった場合に備え、`.github/workflows/daily_sync.yml` 側にも **07:47 / 08:19 / 09:43 JST の3本の保険スケジュール** を設定済みです（本日分が1回でも成功していれば、保険側は自動スキップされます）。

---

## ステップ1：GitHub で専用トークン（合言葉）を発行する

1. GitHub にログインした状態で、右上のアイコン → **Settings** を開く
2. 左メニューの一番下にある **Developer settings** を開く
3. **Personal access tokens** → **Fine-grained tokens**（または Tokens (classic)）を開く
4. **Generate new token** をクリックし、以下を設定して作成する
   - **Token name**: `outdoor-race-hub-gas-trigger`（任意）
   - **Expiration**: `No expiration`（または `1 year` 等、期限切れ時は再発行）
   - **Repository access**: `Only select repositories` → `yachimaru-sports/outdoor-race-hub` を選択
   - **Permissions（Repository permissions）**:
     - **Actions**: `Read and write`
   - ※ `Tokens (classic)` を使う場合は、`workflow` にチェックを入れて発行してください。
5. 表示されたトークン（`github_pat_...` または `ghp_...`）をコピーして控える（この画面を閉じると再表示されません）。

---

## ステップ2：Google Apps Script にコードを貼り付ける

1. [Google Apps Script](https://script.google.com/) を開く（Googleアカウントでログイン）
2. 左上の **「新しいプロジェクト」** をクリック
3. 画面上部の「無題のプロジェクト」をクリックし、`OUTDOOR_RACE_HUB_毎朝起動` などに名前を変更
4. エディタに最初から書かれている `function myFunction() { ... }` をすべて消し、以下のコードをそのまま貼り付ける

```javascript
const REPO_OWNER = 'yachimaru-sports';
const REPO_NAME = 'outdoor-race-hub';
const WORKFLOW_FILE = 'daily_sync.yml';
const BRANCH = 'main';

/**
 * 毎朝 7:30 頃に自動実行されるメイン関数
 */
function triggerDailySync() {
  const token = PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN');
  if (!token) {
    throw new Error('スクリプトプロパティに GITHUB_TOKEN が設定されていません。');
  }

  // 本日（JST）すでに成功済み・実行中ならスキップ（二重実行防止）
  if (hasTodayRun_(token)) {
    console.log('本日分（JST）はすでに実行済みまたは実行中のためスキップします。');
    return;
  }

  const url = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/actions/workflows/${WORKFLOW_FILE}/dispatches`;
  const res = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    payload: JSON.stringify({
      ref: BRANCH,
      inputs: {
        update_trend: false,
      },
    }),
    muteHttpExceptions: true,
  });

  const code = res.getResponseCode();
  if (code !== 204) {
    throw new Error(`GitHub Actions 起動失敗 (HTTP ${code}): ${res.getContentText()}`);
  }
  console.log('GitHub Actions (daily_sync.yml) を正常に起動しました。');
}

/**
 * 本日（JST）すでに成功・実行中・待機中のワークフローがあるか確認
 */
function hasTodayRun_(token) {
  const url = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/actions/workflows/${WORKFLOW_FILE}/runs?per_page=5`;
  const res = UrlFetchApp.fetch(url, {
    method: 'get',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    muteHttpExceptions: true,
  });

  if (res.getResponseCode() !== 200) {
    console.warn(`実行履歴の取得に失敗したため続行します (HTTP ${res.getResponseCode()})`);
    return false;
  }

  const data = JSON.parse(res.getContentText());
  const todayJst = Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd');

  return (data.workflow_runs || []).some((run) => {
    const runDateJst = Utilities.formatDate(new Date(run.created_at), 'Asia/Tokyo', 'yyyy-MM-dd');
    if (runDateJst !== todayJst) return false;
    return run.conclusion === 'success' || run.status === 'in_progress' || run.status === 'queued';
  });
}

/**
 * 【初回のみ手動実行】毎日 07:30（±15分）に動くトリガーを自動登録する
 */
function setupDailyTrigger() {
  // 既存の同名トリガーを重複防止のため削除
  ScriptApp.getProjectTriggers().forEach((t) => {
    if (t.getHandlerFunction() === 'triggerDailySync') {
      ScriptApp.deleteTrigger(t);
    }
  });

  ScriptApp.newTrigger('triggerDailySync')
    .timeBased()
    .inTimezone('Asia/Tokyo')
    .everyDays(1)
    .atHour(7)
    .nearMinute(30)
    .create();

  console.log('毎日 07:30（JST）頃の自動起動トリガーを登録しました。');
}
```

5. 上部のフロッピーディスクアイコン（**「プロジェクトを保存」**）をクリック（または `Ctrl + S`）

---

## ステップ3：トークンを安全に保存する

1. 左メニューの歯車アイコン（**「プロジェクトの設定」**）をクリック
2. 一番下の **「スクリプト プロパティ」** → **「スクリプト プロパティを追加」** をクリック
3. 以下を入力して **「スクリプト プロパティを保存」** をクリック
   - **プロパティ**: `GITHUB_TOKEN`
   - **値**: ステップ1でコピーした GitHub トークン

---

## ステップ4：タイマー登録＆動作確認（初回のみ）

1. 左メニューの `< >`（**「エディタ」**）に戻る
2. 上部ツールバーの関数選択プルダウン（「`triggerDailySync`」と書かれている箇所）を **`setupDailyTrigger`** に切り替える
3. すぐ左の **「実行」** をクリック
   - 初回は「承認が必要です」と出るため、**「権限を確認」→ 自分のGoogleアカウントを選択 →（「このアプリはGoogleで確認されていません」と出た場合は左下の「詳細」→「OUTDOOR_RACE_HUB_毎朝起動（安全ではないページ）に移動」）→「許可」** をクリック
4. 下部の実行ログに `毎日 07:30（JST）頃の自動起動トリガーを登録しました。` と出ればタイマー登録完了です。
5. （任意）今すぐ動くかテストしたい場合は、関数選択を **`triggerDailySync`** に戻して **「実行」** を押すと、GitHub Actions が即座に開始されます。

以上で、PCの電源がオフでも毎朝 7:30 前後に GitHub の自動更新が起動するようになります。
