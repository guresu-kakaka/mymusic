// 全局系统返回（侧滑 / 返回键）分发器。
// 背景：本应用的“页面”大多是 Index 内的状态覆盖层或子组件内的二级面板，
// 没有使用 router / Navigation 路由栈，系统返回栈为空，侧滑会直接退出应用。
// 各覆盖层/内嵌视图在 aboutToAppear 时注册一个返回处理器，aboutToDisappear 注销；
// Index 的 onBackPress 从最上层（后注册）开始询问，处理器消费了返回事件就返回 true。
export type BackHandler = () => boolean;

class BackDispatcher {
  private handlers: BackHandler[] = [];

  register(handler: BackHandler): () => void {
    this.handlers.push(handler);
    return () => {
      const idx = this.handlers.indexOf(handler);
      if (idx >= 0) {
        this.handlers.splice(idx, 1);
      }
    };
  }

  // 从栈顶（最后注册）向栈底分发；任一处理器返回 true 即视为已消费。
  dispatch(): boolean {
    for (let i = this.handlers.length - 1; i >= 0; i--) {
      if (this.handlers[i]()) {
        return true;
      }
    }
    return false;
  }
}

export const backDispatcher: BackDispatcher = new BackDispatcher();
