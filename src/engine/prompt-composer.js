export class PromptComposer {
  composeRound1(topic, role, fileContents = null, hasProjectPath = false) {
    let prompt = '';

    if (hasProjectPath) {
      prompt += '重要：你目前在一個專案目錄中。請先讀取相關的專案檔案（如 README、CLAUDE.md、主要程式碼）再回答，確保你的分析基於實際程式碼而非猜測。\n\n';
    }

    if (role?.systemPrompt) {
      prompt += role.systemPrompt + '\n\n';
    }

    prompt += `## 議題\n${topic}`;

    if (fileContents) {
      prompt += `\n\n## 附件內容\n${fileContents}`;
    }

    prompt += '\n\n請提出你的觀點和分析。';

    return prompt;
  }

  composeRound2Plus(topic, role, peerResponses, roundNumber, fileContents = null, moderatorComment = null) {
    let prompt = '';

    if (role?.crossReviewPrompt) {
      prompt += role.crossReviewPrompt + '\n\n';
    } else if (role?.systemPrompt) {
      prompt += role.systemPrompt + '\n\n';
    }

    prompt += `## 議題\n${topic}\n\n`;
    prompt += `## 第 ${roundNumber} 輪討論\n\n`;
    prompt += `以下是其他參與者在上一輪的觀點：\n\n`;

    for (const resp of peerResponses) {
      prompt += `### ${resp.name} 的觀點\n${resp.text}\n\n`;
    }

    if (moderatorComment) {
      prompt += `### 主持人補充\n${moderatorComment}\n\n`;
    }

    if (fileContents) {
      prompt += `## 附件內容\n${fileContents}\n\n`;
    }

    prompt += '請針對每位參與者（必須指名），依以下結構回應：\n\n';
    prompt += '## 逐一回應\n';
    prompt += '針對每位參與者：\n';
    prompt += '1. 最有價值的觀點（說明為什麼）\n';
    prompt += '2. 最弱或有誤的主張（附反駁論點）\n';
    prompt += '3. 該參與者遺漏的風險或假設\n\n';
    prompt += '## 更新立場\n';
    prompt += '4. 你修正了什麼、維持了什麼、為什麼\n\n';
    prompt += '## 摘要\n';
    prompt += '- 同意項目（最多 3 個）\n';
    prompt += '- 分歧項目（最多 3 個，按影響程度排序）\n';
    prompt += '- 待釐清的開放問題\n';
    prompt += '- 信心度（0-100）及主要不確定因素\n';

    return prompt;
  }

  composeChairSynthesis(topic, allRounds, role = null) {
    let prompt = '';

    if (role?.systemPrompt) {
      prompt += '你是本次討論的主席。' + '\n\n';
    }

    prompt += `## 議題\n${topic}\n\n`;
    prompt += `## 完整討論紀錄\n\n`;

    for (const round of allRounds) {
      prompt += `### 第 ${round.number} 輪\n\n`;
      for (const resp of round.responses) {
        prompt += `**${resp.name}**:\n${resp.text}\n\n`;
      }
      if (round.moderatorComment) {
        prompt += `**主持人**: ${round.moderatorComment}\n\n`;
      }
    }

    prompt += '請綜合以上所有討論，產生以下內容。每個要點必須註明出處（模型名稱, 第幾輪）。\n\n';
    prompt += '## 共識\n列出所有參與者都同意的要點。每點附 (模型, 輪次) 佐證。\n\n';
    prompt += '## 分歧\n列出仍存在分歧的議題，以及各方立場。按影響程度排序。\n\n';
    prompt += '## 行動項目\n基於討論結果，建議的具體下一步行動。標示優先順序。\n\n';
    prompt += '## 信心度\n對整體討論品質和結論可靠度的評估（1-10），並說明主要不確定因素。\n';

    return prompt;
  }
}
