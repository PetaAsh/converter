interface NbpRate {
  currency: string;
  code: string;
  mid: number;
}

interface NbpTableResponse {
  table: string;
  no: string;
  effectiveDate: string;
  rates: NbpRate[];
}

// Інтерфейс для історичного ряду однієї валюти
interface NbpHistoryPoint {
  no: string;
  effectiveDate: string;
  mid: number;
}

interface NbpHistoryResponse {
  table: string;
  currency: string;
  code: string;
  rates: NbpHistoryPoint[];
}

interface HistoryEntry {
  id: number;
  summary: string;
  timestamp: string;
}

const NBP_TABLE_URL = "https://api.nbp.pl/api/exchangerates/tables/A/";
const HISTORY_STORAGE_KEY = "nbp_converter_history";
const POPULAR_CODES = ["USD", "EUR", "UAH", "GBP", "CZK"];
const MAX_HISTORY_ITEMS = 10;

// Елементи DOM
const form = document.querySelector<HTMLFormElement>("#converter-form")!;
const amountInput = document.querySelector<HTMLInputElement>("#amount")!;
const fromSelect = document.querySelector<HTMLSelectElement>("#from-currency")!;
const toSelect = document.querySelector<HTMLSelectElement>("#to-currency")!;
const swapBtn = document.querySelector<HTMLButtonElement>("#swap-btn")!;
const submitBtn = document.querySelector<HTMLButtonElement>("#submit-btn")!;
const resultDiv = document.querySelector<HTMLDivElement>("#result")!;
const rateInfoDiv = document.querySelector<HTMLDivElement>("#rate-info")!;
const chartTitle = document.querySelector<HTMLHeadingElement>("#chart-title")!;
const chartContainer =
  document.querySelector<HTMLDivElement>("#chart-container")!;
const chartMetaDiv = document.querySelector<HTMLDivElement>("#chart-meta")!;
const popularTableBody = document.querySelector<HTMLTableSectionElement>(
  "#popular-rates-body",
)!;
const tableDateSpan = document.querySelector<HTMLSpanElement>("#table-date")!;
const historyListUl =
  document.querySelector<HTMLUListElement>("#history-list")!;
const clearHistoryBtn =
  document.querySelector<HTMLButtonElement>("#clear-history-btn")!;

let ratesList: NbpRate[] = [];
let effectiveDate = "";

// 1. Ініціалізація додатка
async function initConverter() {
  renderHistory();

  try {
    const response = await fetch(NBP_TABLE_URL);
    if (!response.ok) throw new Error(`Помилка HTTP: ${response.status}`);

    const data: NbpTableResponse[] = await response.json();
    const tableData = data[0];
    effectiveDate = tableData.effectiveDate;

    const plnBase: NbpRate = { currency: "polski złoty", code: "PLN", mid: 1 };
    ratesList = [plnBase, ...tableData.rates];

    populateSelect(fromSelect, "PLN");
    populateSelect(toSelect, "UAH");
    renderPopularTable();

    fromSelect.disabled = false;
    toSelect.disabled = false;
    swapBtn.disabled = false;
    submitBtn.disabled = false;

    calculateAndRender(false);
    updateChart(); // Завантажуємо графік для початкової пари
  } catch (error) {
    resultDiv.style.color = "red";
    resultDiv.textContent = `Не вдалося завантажити курси NBP: ${
      error instanceof Error ? error.message : "Помилка мережі"
    }`;
  }
}

function populateSelect(selectElement: HTMLSelectElement, defaultCode: string) {
  selectElement.innerHTML = "";
  ratesList.forEach((item) => {
    const option = document.createElement("option");
    option.value = item.code;
    option.textContent = `${item.code} — ${item.currency}`;
    if (item.code === defaultCode) option.selected = true;
    selectElement.append(option);
  });
}

// 2. Завантаження історії за 14 днів та рендер SVG-графіка
async function fetchLast14Days(code: string): Promise<NbpHistoryPoint[]> {
  const url = `https://api.nbp.pl/api/exchangerates/rates/a/${code.toLowerCase()}/last/14/?format=json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Помилка завантаження історії для ${code}`);
  const data: NbpHistoryResponse = await res.json();
  return data.rates;
}

async function updateChart() {
  const fromCode = fromSelect.value;
  const toCode = toSelect.value;
  chartTitle.textContent = `Динаміка: 1 ${fromCode} → ${toCode} (останні 14 днів)`;

  if (fromCode === toCode) {
    chartContainer.innerHTML = `<span style="color: #888;">Оберіть дві різні валюти для побудови графіка.</span>`;
    chartMetaDiv.innerHTML = "";
    return;
  }

  chartContainer.innerHTML = `<span style="color: #666;">Оновлення графіка...</span>`;
  chartMetaDiv.innerHTML = "";

  try {
    let points: { date: string; value: number }[] = [];

    if (fromCode === "PLN") {
      // 1 PLN у цільову валюту = 1 / курс валюти
      const toHistory = await fetchLast14Days(toCode);
      points = toHistory.map((p) => ({
        date: p.effectiveDate,
        value: 1 / p.mid,
      }));
    } else if (toCode === "PLN") {
      // 1 іноземна валюта у PLN = прямий курс з NBP
      const fromHistory = await fetchLast14Days(fromCode);
      points = fromHistory.map((p) => ({
        date: p.effectiveDate,
        value: p.mid,
      }));
    } else {
      // Крос-курс між двома іноземними валютами: завантажуємо обидва ряди паралельно
      const [fromHistory, toHistory] = await Promise.all([
        fetchLast14Days(fromCode),
        fetchLast14Days(toCode),
      ]);
      points = fromHistory.map((p, idx) => ({
        date: p.effectiveDate,
        value: p.mid / (toHistory[idx]?.mid ?? 1),
      }));
    }

    renderSvgChart(points, toCode);
  } catch (err) {
    chartContainer.innerHTML = `<span style="color: red;">Не вдалося побудувати графік.</span>`;
  }
}

function renderSvgChart(
  points: { date: string; value: number }[],
  targetCode: string,
) {
  const width = 460;
  const height = 140;
  const padding = 16;

  const values = points.map((p) => p.value);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const range = maxVal - minVal || 1; // Захист від ділення на нуль, якщо курс не змінювався

  // Обчислюємо координати (X, Y) для кожної з 14 точок
  const coords = points.map((pt, index) => {
    const x = padding + (index / (points.length - 1)) * (width - padding * 2);
    const y =
      height - padding - ((pt.value - minVal) / range) * (height - padding * 2);
    return { x, y, ...pt };
  });

  const polylinePoints = coords
    .map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`)
    .join(" ");

  const circlesSvg = coords
    .map(
      (c) => `
      <circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="4" fill="#dc143c" style="cursor: pointer;">
        <title>${c.date}: ${c.value.toFixed(4)} ${targetCode}</title>
      </circle>`,
    )
    .join("");

  chartContainer.innerHTML = `
    <svg viewBox="0 0 ${width} ${height}">
      <polyline fill="none" stroke="#dc143c" stroke-width="2.5" points="${polylinePoints}" />
      ${circlesSvg}
    </svg>
  `;

  chartMetaDiv.innerHTML = `
    <span>Мін: <strong>${minVal.toFixed(4)}</strong> ${targetCode}</span>
    <span>Період: ${points[0].date} — ${points[points.length - 1].date}</span>
    <span>Макс: <strong>${maxVal.toFixed(4)}</strong> ${targetCode}</span>
  `;
}

// 3. Рендер таблиці популярних валют до PLN
function renderPopularTable() {
  tableDateSpan.textContent = `від ${effectiveDate}`;
  popularTableBody.innerHTML = "";

  POPULAR_CODES.forEach((code) => {
    const rateObj = ratesList.find((r) => r.code === code);
    if (!rateObj) return;

    const tr = document.createElement("tr");
    tr.dataset.code = rateObj.code; // Зберігаємо код валюти в data-атрибуті
    tr.title = `Натисніть, щоб обрати ${rateObj.code}`;

    // Підсвічуємо рядок, якщо ця валюта зараз обрана у формі
    if (toSelect.value === rateObj.code) {
      tr.classList.add("active-row");
    }

    tr.innerHTML = `
      <td><strong>${rateObj.code}</strong></td>
      <td>${rateObj.currency}</td>
      <td>${rateObj.mid.toFixed(4)} PLN</td>
    `;
    popularTableBody.append(tr);
  });
}

// 4. Розрахунок та збереження в історію
function calculateAndRender(saveToHistory = false) {
  const amount = parseFloat(amountInput.value);
  const fromCode = fromSelect.value;
  const toCode = toSelect.value;

  if (isNaN(amount) || amount <= 0) {
    resultDiv.textContent = "Введіть коректну суму більше нуля.";
    rateInfoDiv.textContent = "";
    return;
  }

  const fromCurrency = ratesList.find((c) => c.code === fromCode);
  const toCurrency = ratesList.find((c) => c.code === toCode);
  if (!fromCurrency || !toCurrency) return;

  const crossRate = fromCurrency.mid / toCurrency.mid;
  const converted = (amount * crossRate).toFixed(2);
  const resultText = `${amount} ${fromCode} = ${converted} ${toCode}`;

  resultDiv.style.color = "#dc143c";
  resultDiv.textContent = resultText;
  rateInfoDiv.textContent = `Курс NBP на ${effectiveDate}: 1 ${fromCode} = ${crossRate.toFixed(4)} ${toCode}`;

  if (saveToHistory) {
    addHistoryEntry(resultText);
  }
}

function getHistory(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function addHistoryEntry(summary: string) {
  const history = getHistory();
  const newEntry: HistoryEntry = {
    id: Date.now(),
    summary,
    timestamp: new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }),
  };

  const updated = [newEntry, ...history].slice(0, MAX_HISTORY_ITEMS);
  localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(updated));
  renderHistory();
}

function renderHistory() {
  const history = getHistory();
  historyListUl.innerHTML = "";

  if (history.length === 0) {
    historyListUl.innerHTML = `<li style="color: #888;">Історія порожня. Натисніть «Конвертувати», щоб зберегти розрахунок.</li>`;
    return;
  }

  history.forEach((item) => {
    const li = document.createElement("li");
    li.innerHTML = `
      <span>${item.summary}</span>
      <span class="history-time">${item.timestamp}</span>
    `;
    historyListUl.append(li);
  });
}

// 5. Обробники подій
swapBtn.addEventListener("click", () => {
  const temp = fromSelect.value;
  fromSelect.value = toSelect.value;
  toSelect.value = temp;
  renderPopularTable();
  calculateAndRender(false);
  updateChart();
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  calculateAndRender(true);
});

clearHistoryBtn.addEventListener("click", () => {
  localStorage.removeItem(HISTORY_STORAGE_KEY);
  renderHistory();
});

// прокрутка до input
amountInput.addEventListener("focus", () => {
  setTimeout(() => {
    amountInput.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  });
});

amountInput.addEventListener("input", () => calculateAndRender(false));
fromSelect.addEventListener("change", () => {
  calculateAndRender(false);
  updateChart();
});
toSelect.addEventListener("change", () => {
  renderPopularTable();
  calculateAndRender(false);
  updateChart();
});

// Делегування події кліку по рядках таблиці популярних курсів
popularTableBody.addEventListener("click", (event) => {
  const target = event.target as HTMLElement;
  const row = target.closest("tr");
  const selectedCode = row?.dataset.code;

  if (!selectedCode) return;

  // Якщо користувач клікнув на валюту, яка вже стоїть у "З валюти" — міняємо їх місцями
  if (fromSelect.value === selectedCode) {
    fromSelect.value = toSelect.value;
  }

  toSelect.value = selectedCode;

  // Оновлюємо підсвічування в таблиці, розрахунок та графік
  renderPopularTable();
  calculateAndRender(false);
  updateChart();
});

initConverter();
