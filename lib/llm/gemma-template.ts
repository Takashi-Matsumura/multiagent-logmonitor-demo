// gemma-3 のチャットテンプレート組み立て。
//
// 実機の /props で確認したテンプレートの要点:
//   - gemma には system ロールが存在しない。system 相当の指示は
//     最初の user ターンの先頭に連結する。
//   - ターンは <start_of_turn>user ... <end_of_turn> / <start_of_turn>model ...<end_of_turn>
//     の形で、user/model が厳密に交互でなければならない
//     (違反すると llama.cpp 側で "Conversation roles must alternate" 例外)。
//   - /completion はネイティブ補完エンドポイントなので、テンプレート適用はこちらの責務。
//     BOS 等の特殊トークンはサーバ側 (add_special) が付与するため、ここでは
//     <start_of_turn>/<end_of_turn> のみを組み立てる。
//
// 本アプリの全エージェントは単発の分類・生成タスクのため、
// 複数ターンの会話履歴は扱わず単一 user ターンのみをサポートする。
export function buildGemmaPrompt(systemPrompt: string, userMessage: string): string {
  const firstTurn = systemPrompt.trim().length > 0 ? `${systemPrompt.trim()}\n\n${userMessage}` : userMessage;
  return `<start_of_turn>user\n${firstTurn}<end_of_turn>\n<start_of_turn>model\n`;
}
