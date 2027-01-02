import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ExpenseChartComponent } from './expense-chart.component';

describe('ExpenseChartComponent', () => {
  const url = '/api/summary/monthly-totals';
  const month = (value: string, amount: number) => ({ month: value, amount, transactionCount: 1 });

  function setup() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ExpenseChartComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(ExpenseChartComponent);
    fixture.detectChanges();
    return {
      fixture,
      component: fixture.componentInstance as any,
      http: TestBed.inject(HttpTestingController),
    };
  }

  it('draws one bar per month and leaves the current month out of the average', () => {
    const { fixture, component, http } = setup();
    http
      .expectOne((request) => request.url === url && request.params.get('months') === '12')
      .flush([month('2026-10-01', 100), month('2026-11-01', 300), month('2026-12-01', 10)]);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('.bar').length).toBe(3);
    expect(component.total()).toBe(410);
    expect(component.average()).toBe(200);
    expect(component.ticks().at(-1)).toBeGreaterThanOrEqual(300);
  });

  it('requests the selected months and tags and drops the outdated request', () => {
    const { fixture, component, http } = setup();
    const outdated = http.expectOne((request) => request.url === url);

    component.months.set(24);
    component.typeId.set(3);
    component.providerId.set(8);
    fixture.detectChanges();

    expect(outdated.cancelled).toBe(true);
    const request = http.expectOne((item) => item.url === url);
    expect(request.request.params.get('months')).toBe('24');
    expect(request.request.params.getAll('tagIds')).toEqual(['3', '8']);
  });

  it('expands a table row with the expenses of that month and collapses it again', () => {
    const { fixture, component, http } = setup();
    component.typeId.set(3);
    fixture.detectChanges();
    http
      .expectOne((request) => request.url === url && request.params.has('tagIds'))
      .flush([month('2028-02-01', 100), month('2028-03-01', 10)]);
    fixture.detectChanges();

    const row = () => fixture.nativeElement.querySelector('.month-row');
    const detail = () => fixture.nativeElement.querySelector('.month-detail');
    row().querySelector('button').click();
    fixture.detectChanges();

    const request = http.expectOne((item) => item.url === '/api/transactions/');
    expect(request.request.params.get('from')).toBe('2028-02-01');
    expect(request.request.params.get('to')).toBe('2028-02-29');
    expect(request.request.params.getAll('tagIds')).toEqual(['3']);
    const movement = { amount: 100, date: '2028-02-05', tags: [] };
    request.flush([
      { ...movement, id: 1, type: 'expense', description: 'Supermercat' },
      { ...movement, id: 2, type: 'income', description: 'Devolució' },
    ]);
    fixture.detectChanges();

    expect(detail().textContent).toContain('Supermercat');
    expect(detail().textContent).not.toContain('Devolució');

    row().click();
    fixture.detectChanges();
    expect(detail()).toBeNull();
  });

  it('switches the chart and the month detail to income', () => {
    const { fixture, component, http } = setup();
    const expenses = http.expectOne((request) => request.url === url);
    expect(expenses.request.params.get('type')).toBe('expense');
    expenses.flush([month('2026-11-01', 50), month('2026-12-01', 10)]);
    fixture.detectChanges();

    const button = [...fixture.nativeElement.querySelectorAll('.segmented button')].find(
      (item: any) => item.textContent.trim() === 'Ingressos',
    ) as HTMLButtonElement;
    button.click();
    fixture.detectChanges();

    const income = http.expectOne((request) => request.url === url);
    expect(income.request.params.get('type')).toBe('income');
    income.flush([month('2026-11-01', 2000), month('2026-12-01', 1000)]);
    fixture.detectChanges();

    expect(component.total()).toBe(3000);
    expect(fixture.nativeElement.querySelector('h2').textContent).toBe('Tots els ingressos');

    fixture.nativeElement.querySelector('.month-row').click();
    fixture.detectChanges();
    const movement = { amount: 100, date: '2026-11-05', tags: [] };
    http.expectOne((item) => item.url === '/api/transactions/').flush([
      { ...movement, id: 1, type: 'expense', description: 'Supermercat' },
      { ...movement, id: 2, type: 'income', description: 'Nòmina' },
    ]);
    fixture.detectChanges();

    const detail = fixture.nativeElement.querySelector('.month-detail');
    expect(detail.textContent).toContain('Nòmina');
    expect(detail.textContent).not.toContain('Supermercat');
  });
});
