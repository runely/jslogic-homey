import Homey from 'homey';
import type { DateTime } from 'luxon';
import formatDateTime from './lib/format-datetime.js';
import getNextTimeout from './lib/get-next-timeout-ms.js';
import luxonDateTime from './lib/luxon-datetime.js';
import ExtendedHomeyApp from './types/ExtendedHomeyApp';
import type { ActionCard, ConditionCard, Timeouts, TriggerCard } from './types/types';

const timeouts: Timeouts = {
  dateMonthBecomes: null
};

class JSLogic extends ExtendedHomeyApp {
  async onInit(): Promise<void> {
    const appName: string =
      typeof Homey.manifest.name === "string" ? Homey.manifest.name : (Homey.manifest.name.en ?? "JavaScript Logic");
    this.log(`${appName} v${Homey.manifest.version} is running on ${this.homey.version}...`);

    if (!Homey.manifest.flow?.actions || !Homey.manifest.flow?.conditions || !Homey.manifest.flow?.triggers) {
      this.logError(
        "[ERROR] - Homey.manifest.flow.actions, Homey.manifest.flow.conditions or Homey.manifest.flow.triggers are missing!"
      );
      throw new Error(
        "[ERROR] - Homey.manifest.flow.actions, Homey.manifest.flow.conditions or Homey.manifest.flow.triggers are missing!"
      );
    }

    // create flow tokens
    await this.homey.flow.createToken('formatted_date', {
      type: 'string',
      title: this.homey.__('flowTokens.formatted_date'),
      value: null
    });
    await this.homey.flow.createToken('formatted_datetime', {
      type: 'string',
      title: this.homey.__('flowTokens.formatted_datetime'),
      value: null
    });

    // timezone
    const timezone = this.homey.clock.getTimezone();

    // register action runListeners
    Homey.manifest.flow.actions.forEach(({ id }) => {
      this.log('Adding runListener for action', id);
      this.homey.flow.getActionCard(id).registerRunListener(async (args, _) => {
        const action = (require(`./handlers/actions/${id}.js`) as { default: ActionCard }).default;
        return await action({
          timezone,
          args, // NOTE: Homey.FlowCard.RunCallback specifies args and state as any
          app: this
        });
      });
    });

    // register condition runListeners
    Homey.manifest.flow.conditions.forEach(({ id }) => {
      this.log('Adding runListener for condition', id);
      this.homey.flow.getConditionCard(id).registerRunListener(async (args, _) => {
        const condition = (require(`./handlers/conditions/${id}.js`) as { default: ConditionCard }).default;
        return condition({
          timezone,
          args, // NOTE: Homey.FlowCard.RunCallback specifies args and state as any
          app: this
        });
      });
    });

    // register trigger runListeners
    Homey.manifest.flow.triggers.forEach(({ id }) => {
      this.log('Adding runListener for trigger', id);
      this.homey.flow.getTriggerCard(id).registerRunListener(async (args, state) => {
        const trigger = (require(`./handlers/triggers/${id}.js`) as { default: TriggerCard }).default;
        return trigger({
          args, // NOTE: Homey.FlowCard.RunCallback specifies args and state as any
          state, // NOTE: Homey.FlowCard.RunCallback specifies args and state as any
          app: this
        });
      });
    });

    this.homey.on('unload', () => {
      if (timeouts.dateMonthBecomes === null) {
        return;
      }

      try {
        this.homey.clearTimeout(timeouts.dateMonthBecomes);
      } catch {}
    });

    // registers a timeout to trigger the "date_month_becomes" card at 00:00 every night
    const dateMonthBecomes = (): void => {
      const now: DateTime = luxonDateTime({ timezone });
      const nextTimeout: number = getNextTimeout(timezone);

      this.log('dateMonthBecomes: Triggering "date_month_becomes" card');
      this.homey.flow
        .getTriggerCard('date_month_becomes')
        .trigger(undefined, { date: now.day, month: now.month - 1 }) // NOTE: Need to take away 1 here since the trigger card is 0 based (leftover from MomentTimezone...)
        .catch(error => this.logError('onInit/dateMonthBecomes: Failed when triggering triggerCard', error));

      if (timeouts.dateMonthBecomes !== null) {
        try {
          this.homey.clearTimeout(timeouts.dateMonthBecomes);
        } catch {}
      }
      timeouts.dateMonthBecomes = this.homey.setTimeout(dateMonthBecomes, nextTimeout);

      this.log(
        `dateMonthBecomes: Next timeout ${formatDateTime(luxonDateTime({ timezone }).plus({ milliseconds: nextTimeout }))}`
      );
    };

    const nextTimeout = getNextTimeout(timezone);
    timeouts.dateMonthBecomes = this.homey.setTimeout(dateMonthBecomes, nextTimeout);

    this.log(
      `onInit/dateMonthBecomes: Next timeout ${formatDateTime(luxonDateTime({ timezone }).plus({ milliseconds: nextTimeout }))}`
    );
  }
}

module.exports = JSLogic;
