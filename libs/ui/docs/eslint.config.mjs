import nx from '@nx/eslint-plugin';
import baseConfig from '#eslint-config';

export default [...nx.configs['flat/typescript'], ...baseConfig];
