import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FinanceApiService } from './finance-api.service';
import { FinanceTransaction, MonthlyTotal, Tag, TagGroup, TransactionType } from './finance.models';

@Component({
  selector: 'app-expense-chart',
  imports: [FormsModule],
  templateUrl: './expense-chart.component.html',
  styleUrl: './expense-chart.component.scss',
})
export class ExpenseChartComponent {
  readonly tagGroups = input<TagGroup[]>([]);

  protected readonly typeOptions: { value: TransactionType; label: string }[] = [
    { value: 'expense', label: 'Despeses' },
    { value: 'income', label: 'Ingressos' },
  ];
  protected readonly transactionType = signal<TransactionType>('expense');
  protected readonly isIncome = computed(() => this.transactionType() === 'income');
  protected readonly noun = computed(() => (this.isIncome() ? 'ingressos' : 'despeses'));

  protected readonly monthOptions = [6, 12, 24];
  protected readonly months = signal(12);
  protected readonly typeId = signal(0);
  protected readonly subtypeId = signal(0);
  protected readonly providerId = signal(0);

  protected readonly data = signal<MonthlyTotal[]>([]);
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);

  protected readonly expandedMonth = signal<string | null>(null);
  protected readonly transactions = signal<FinanceTransaction[] | null>(null);
  protected readonly transactionsFailed = signal(false);

  private readonly tagIds = computed(() =>
    [this.typeId(), this.subtypeId(), this.providerId()].filter((id) => id > 0),
  );

  protected readonly typeTags = computed(() => this.tagsOf('tipus'));
  protected readonly subtypeTags = computed(() => this.tagsOf('subtipus'));
  protected readonly providerTags = computed(() => this.tagsOf('proveïdor'));

  protected readonly selectionLabel = computed(() => {
    const names = [
      this.typeTags().find((tag) => tag.id === this.typeId())?.name,
      this.subtypeTags().find((tag) => tag.id === this.subtypeId())?.name,
      this.providerTags().find((tag) => tag.id === this.providerId())?.name,
    ].filter(Boolean);
    if (names.length) {
      return names.join(' · ');
    }
    return this.isIncome() ? 'Tots els ingressos' : 'Totes les despeses';
  });

  protected readonly total = computed(() =>
    this.data().reduce((sum, item) => sum + item.amount, 0),
  );

  // L'últim mes encara està en curs i faria baixar la mitjana.
  protected readonly average = computed(() => {
    const complete = this.data().slice(0, -1);
    return complete.length
      ? complete.reduce((sum, item) => sum + item.amount, 0) / complete.length
      : 0;
  });

  protected readonly highest = computed(() =>
    this.data().reduce<MonthlyTotal | null>(
      (max, item) => (item.amount > (max?.amount ?? 0) ? item : max),
      null,
    ),
  );

  protected readonly ticks = computed(() => {
    const max = this.highest()?.amount ?? 0;
    if (!max) {
      return [0];
    }

    const roughStep = max / 4;
    const magnitude = 10 ** Math.floor(Math.log10(roughStep));
    const factor = [1, 2, 5, 10].find((value) => value * magnitude >= roughStep) ?? 10;
    const step = Math.max(1, factor * magnitude);
    const count = Math.ceil(max / step);
    return Array.from({ length: count + 1 }, (_, index) => index * step);
  });

  private readonly api = inject(FinanceApiService);

  constructor() {
    effect((onCleanup) => {
      const type = this.transactionType();
      const tagIds = this.tagIds();
      const months = this.months();

      this.loading.set(true);
      this.failed.set(false);
      const subscription = this.api.getMonthlyTotals(type, months, tagIds).subscribe({
        next: (data) => {
          this.data.set(data);
          this.loading.set(false);
        },
        error: () => {
          this.data.set([]);
          this.failed.set(true);
          this.loading.set(false);
        },
      });
      onCleanup(() => subscription.unsubscribe());
    });

    effect((onCleanup) => {
      const type = this.transactionType();
      const month = this.expandedMonth();
      const tagIds = this.tagIds();

      this.transactions.set(null);
      this.transactionsFailed.set(false);
      if (!month) {
        return;
      }

      const subscription = this.api
        .getTransactions(month, this.lastDayOfMonth(month), tagIds)
        .subscribe({
          next: (items) =>
            this.transactions.set(items.filter((item) => item.type === type)),
          error: () => this.transactionsFailed.set(true),
        });
      onCleanup(() => subscription.unsubscribe());
    });
  }

  protected toggleMonth(month: string): void {
    this.expandedMonth.update((current) => (current === month ? null : month));
  }

  protected tagNames(transaction: FinanceTransaction): string {
    return transaction.tags.map((tag) => tag.name).join(' · ');
  }

  protected shortDate(date: string): string {
    return `${date.slice(8, 10)}/${date.slice(5, 7)}`;
  }

  protected clearFilters(): void {
    this.typeId.set(0);
    this.subtypeId.set(0);
    this.providerId.set(0);
  }

  protected percentage(amount: number): number {
    const max = this.ticks().at(-1);
    return max ? (amount / max) * 100 : 0;
  }

  protected shortMonth(month: string): string {
    return this.formatMonth(month, { month: 'short' }).replace('.', '').replace(/^(de |d[’'])/, '');
  }

  protected longMonth(month: string): string {
    const label = this.formatMonth(month, { month: 'long' });
    return `${label.charAt(0).toLocaleUpperCase('ca')}${label.slice(1)} ${month.slice(0, 4)}`;
  }

  protected showYear(month: string, index: number): boolean {
    return index === 0 || month.slice(5, 7) === '01';
  }

  protected formatCurrency(value: number, decimals = 2): string {
    return new Intl.NumberFormat('ca-ES', {
      style: 'currency',
      currency: 'EUR',
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(value);
  }

  private lastDayOfMonth(month: string): string {
    const [year, monthNumber] = month.split('-').map(Number);
    return new Date(Date.UTC(year, monthNumber, 0)).toISOString().slice(0, 10);
  }

  private formatMonth(month: string, options: Intl.DateTimeFormatOptions): string {
    return new Intl.DateTimeFormat('ca-ES', options).format(new Date(`${month}T12:00:00`));
  }

  private tagsOf(groupName: string): Tag[] {
    return (
      this.tagGroups().find((group) => group.name.toLocaleLowerCase('ca') === groupName)?.tags ?? []
    );
  }
}
