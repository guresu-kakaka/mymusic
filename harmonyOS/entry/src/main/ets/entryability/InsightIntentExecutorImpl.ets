import { InsightIntentExecutor, insightIntent } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { IntentPlaybackService } from '../service/IntentPlaybackService';

/**
 * 意图框架执行器：HiCar / 小艺语音搜播、车机播控冷启动、历史歌单续播。
 * 前台模式下页面已由 EntryAbility 加载，直接驱动播放器即可，不重复 loadContent。
 */
export default class InsightIntentExecutorImpl extends InsightIntentExecutor {
  async onExecuteInUIAbilityForegroundMode(
    name: string,
    param: Record<string, Object>,
    pageLoader: window.WindowStage
  ): Promise<insightIntent.ExecuteResult> {
    hilog.info(0x0000, 'OnkyoUnit01', `intent foreground: ${name}`);
    const result = await IntentPlaybackService.handle(param);
    const executeResult: insightIntent.ExecuteResult = {
      code: result.code,
      result: { message: result.message },
    };
    return executeResult;
  }

  async onExecuteInUIAbilityBackgroundMode(
    name: string,
    param: Record<string, Object>
  ): Promise<insightIntent.ExecuteResult> {
    hilog.info(0x0000, 'OnkyoUnit01', `intent background: ${name}`);
    const result = await IntentPlaybackService.handle(param);
    const executeResult: insightIntent.ExecuteResult = {
      code: result.code,
      result: { message: result.message },
    };
    return executeResult;
  }
}
