export function generateTicket() {
  const ranges = Array.from({ length: 9 }, (_, column) => [
    column === 0 ? 1 : column * 10,
    column === 8 ? 90 : column * 10 + 9,
  ]);
  let columnRows;

  for (let attempt = 0; attempt < 100 && !columnRows; attempt += 1) {
    const rowCounts = [0, 0, 0];
    const candidateColumns = Array.from({ length: 9 }, () => []);

    for (let column = 0; column < 9; column += 1) {
      const availableRows = [0, 1, 2].filter((row) => rowCounts[row] < 5);
      const row = availableRows[Math.floor(Math.random() * availableRows.length)];
      candidateColumns[column].push(row);
      rowCounts[row] += 1;
    }

    let remaining = 6;
    while (remaining > 0) {
      const available = [];
      for (let column = 0; column < 9; column += 1) {
        if (candidateColumns[column].length >= 3) continue;
        for (let row = 0; row < 3; row += 1) {
          if (rowCounts[row] < 5 && !candidateColumns[column].includes(row)) available.push([column, row]);
        }
      }
      if (!available.length) break;
      const [column, row] = available[Math.floor(Math.random() * available.length)];
      candidateColumns[column].push(row);
      rowCounts[row] += 1;
      remaining -= 1;
    }
    if (remaining === 0) columnRows = candidateColumns;
  }

  if (!columnRows) throw new Error("Could not generate a valid ticket. Please try again.");

  const grid = Array.from({ length: 3 }, () => Array(9).fill(null));
  columnRows.forEach((assignedRows, column) => {
    const [min, max] = ranges[column];
    const numbers = Array.from({ length: max - min + 1 }, (_, index) => min + index)
      .sort(() => Math.random() - 0.5)
      .slice(0, assignedRows.length)
      .sort((a, b) => a - b);
    assignedRows.sort((a, b) => a - b).forEach((row, index) => {
      grid[row][column] = numbers[index];
    });
  });
  return grid;
}
