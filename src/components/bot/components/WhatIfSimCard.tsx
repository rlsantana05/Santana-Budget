import React, { useMemo } from 'react';
import type { WhatIfSimProps } from '../../../engine/sduiContract';
import { simulateWhatIfScenario } from '../../../engine/sduiTools';
import { useBudget } from '../../../store/BudgetContext';
import { getTodayISO } from '../../../utils/format';
import { WhatIfSimulatorCard } from '../../workspace/WhatIfSimulatorCard';

export const WhatIfSimCard: React.FC<WhatIfSimProps> = ({
  scenarioLabel,
  defaultAmountCents,
  categoryId,
}) => {
  const { state, selectedMonth, setIsQuickSwapOpen } = useBudget();

  const simProps = useMemo(
    () => simulateWhatIfScenario(state, {
      mode: 'one_time_spend',
      selectedMonth,
      asOfDate: getTodayISO(),
      oneTimeSpendCents: defaultAmountCents,
      categoryId,
      scenarioLabel,
    }),
    [state, selectedMonth, defaultAmountCents, categoryId, scenarioLabel],
  );

  return (
    <WhatIfSimulatorCard
      data={simProps}
      onEnterBalance={() => setIsQuickSwapOpen(true)}
    />
  );
};
