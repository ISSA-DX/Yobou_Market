import { Component } from 'react';
import { t as translate } from '../i18n/core';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, info: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    // eslint-disable-next-line no-console
    console.error('ErrorBoundary caught:', error, info);
    this.setState({ info });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="p-6 text-red-600 bg-red-50 min-h-screen">
          <h1 className="font-bold text-lg mb-2">{translate("Something went wrong")}</h1>
          <p className="text-sm">{translate("The page hit an unexpected error. Reload to continue.")}</p>
          <button type="button" onClick={() => window.location.reload()} className="btn-primary mt-4 min-h-[44px] px-5">{translate("Reload")}</button>
        </div>
      );
    }
    return this.props.children;
  }
}