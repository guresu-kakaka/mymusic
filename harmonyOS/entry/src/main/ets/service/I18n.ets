import { resourceManager } from '@kit.LocalizationKit';

class I18nService {
  private rm: resourceManager.ResourceManager | null = null;

  init(rm: resourceManager.ResourceManager): void {
    this.rm = rm;
  }

  str(res: Resource): string {
    if (this.rm === null) {
      return '';
    }
    return this.rm.getStringSync(res.id);
  }

  text(value: ResourceStr): string {
    if (typeof value === 'string') {
      return value;
    }
    return this.str(value);
  }

  format(res: Resource, ...args: (string | number)[]): string {
    let out = this.str(res);
    for (let i = 0; i < args.length; i++) {
      out = out.split(`{${i}}`).join(String(args[i]));
    }
    return out;
  }
}

export const i18n = new I18nService();
