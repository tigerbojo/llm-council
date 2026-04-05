export class PromptComposer {
  composeRound1(topic, role, fileContents = null) {
    let prompt = '';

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

    prompt += '請針對以上觀點：\n';
    prompt += '1. 指出你同意的部分及理由\n';
    prompt += '2. 指出你不同意的部分及理由\n';
    prompt += '3. 補充其他人遺漏的重要觀點\n';
    prompt += '4. 修正或強化你自己的立場\n';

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

    prompt += '請綜合以上所有討論，產生以下內容：\n\n';
    prompt += '## 共識\n列出所有參與者都同意的要點。\n\n';
    prompt += '## 分歧\n列出仍存在分歧的議題，以及各方立場。\n\n';
    prompt += '## 行動項目\n基於討論結果，建議的具體下一步行動。\n\n';
    prompt += '## 信心度\n對整體討論品質和結論可靠度的評估（1-10）。\n';

    return prompt;
  }
}
